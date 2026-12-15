"""Review graph tests with a fake LLM."""
import pytest

from app.graphs import review_graph
from app.llm.adapter import LLMError
from app.schemas.clauses import (
    CLAUSE_DEFINITIONS,
    ClauseLLMOutput,
    ExtractedClause,
    RiskLLMOutput,
    RiskRationaleOutput,
)
from app.services.risk_rubric import check_rules

QUOTES = {
    "governing_law": "governed by the laws of the State of Delaware",
    "termination": "Either party may terminate this Agreement for convenience",
    "liability_cap": "shall not exceed USD 50,000",
}


def fake_llm_factory(bad_first_for=None):
    """Extraction fake: finds three clauses by looking at the evidence it is shown."""
    calls = {"count": 0, "bad_given": False}

    def fake(messages, schema):
        calls["count"] += 1
        if schema is RiskLLMOutput:
            return RiskLLMOutput(concern_found=False, explanation="", quote="")
        if schema is RiskRationaleOutput:
            return RiskRationaleOutput(rationale="The rule identifies a clause detail for manual review.")
        text = messages[-1].content
        clause_type = text.split("Clause type: ")[1].split("\n")[0]
        quote = QUOTES.get(clause_type)
        if quote is None or quote not in text:
            return ClauseLLMOutput(found=False, clause_text="", evidence_chunk_id="", confidence=0.9)
        chunk_id = text.split("[chunk_id: ")[1].split(" |")[0]
        for part in text.split("[chunk_id: ")[1:]:  # use the chunk that really holds the quote
            if quote in part:
                chunk_id = part.split(" |")[0]
        if clause_type == bad_first_for and not calls["bad_given"]:
            calls["bad_given"] = True
            return ClauseLLMOutput(found=True, clause_text="made up text that is not in the contract",
                                   evidence_chunk_id=chunk_id, confidence=0.9)
        return ClauseLLMOutput(found=True, clause_text=quote, evidence_chunk_id=chunk_id, confidence=0.8)

    return fake, calls


def test_review_extracts_all_categories_in_parallel(monkeypatch, contract_id):
    fake, _ = fake_llm_factory()
    monkeypatch.setattr(review_graph, "ask_structured", fake)

    state = review_graph.run_review(contract_id)
    assert state["status"] == "done"
    clauses = {c["clause_type"]: c for c in state["report"]["clauses"]}
    assert list(clauses) == list(CLAUSE_DEFINITIONS)  # fixed order, all 8 present

    assert clauses["governing_law"]["found"] is True
    assert clauses["governing_law"]["page_number"] == 1
    assert clauses["termination"]["page_number"] == 2
    assert clauses["liability_cap"]["found"] is True
    assert clauses["non_compete"]["found"] is False  # not in this contract
    assert state["report"]["any_clause_found"] is True


def test_invalid_extraction_is_retried_once(monkeypatch, contract_id):
    fake, calls = fake_llm_factory(bad_first_for="governing_law")
    monkeypatch.setattr(review_graph, "ask_structured", fake)
    state = review_graph.run_review(contract_id)
    clause = next(c for c in state["report"]["clauses"] if c["clause_type"] == "governing_law")
    assert calls["bad_given"] is True
    assert clause["found"] is True  # the retry fixed it


def test_invented_text_that_stays_invalid_becomes_not_found(monkeypatch, contract_id):
    def always_bad(messages, schema):
        if schema is RiskLLMOutput:
            return RiskLLMOutput(concern_found=False, explanation="", quote="")
        return ClauseLLMOutput(found=True, clause_text="invented words that are not present anywhere",
                               evidence_chunk_id="nope", confidence=1.0)

    monkeypatch.setattr(review_graph, "ask_structured", always_bad)
    state = review_graph.run_review(contract_id)
    for clause in state["report"]["clauses"]:
        assert clause["found"] is False  # nothing invented survives


def test_llm_outage_is_reported_not_hidden(monkeypatch, contract_id):
    def broken(messages, schema):
        raise LLMError("down")

    monkeypatch.setattr(review_graph, "ask_structured", broken)
    state = review_graph.run_review(contract_id)
    assert state["status"] == "done"
    assert state["report"]["warnings"]  # the user can see extraction failed
    assert state["report"]["any_clause_found"] is False
    # a failed extraction must NOT be reported as a "clause not found" risk
    assert not any(f["risk_name"] == "Clause not found" for f in state["report"]["risk_flags"])


def test_unknown_contract_gives_error_status():
    state = review_graph.run_review("e" * 32)
    assert state["status"] == "error"


def make_clause(kind, text, found=True):
    if not found:
        return ExtractedClause(clause_type=kind, found=False, confidence=1.0, note="No relevant text was retrieved")
    return ExtractedClause(clause_type=kind, clause_text=text, page_number=1, evidence_chunk_id="c1",
                           found=True, confidence=0.9)


def test_rubric_flags_unlimited_liability_as_high():
    flags = check_rules(make_clause("liability_cap", "Liability under this Agreement is unlimited."))
    assert flags[0].severity == "high" and flags[0].evidence_chunk_id == "c1"


def test_rubric_does_not_treat_missing_clauses_as_dangerous():
    for kind in CLAUSE_DEFINITIONS:
        for flag in check_rules(make_clause(kind, "", found=False)):
            assert flag.severity in ("info", "low")


def test_rubric_long_non_compete_and_auto_renewal():
    long_nc = check_rules(make_clause("non_compete", "Employee shall not compete for five (5) years."))
    assert any(f.severity == "high" for f in long_nc)
    short_nc = check_rules(make_clause("non_compete", "Employee shall not compete for 6 months."))
    assert not any(f.severity == "high" for f in short_nc)
    renewal = check_rules(make_clause("renewal_expiration", "The term will automatically renew each year."))
    assert renewal[0].severity == "medium"


@pytest.mark.parametrize(
    ("kind", "text", "rule"),
    [
        ("termination", "Customer may terminate this Agreement for convenience.", "one_sided_termination"),
        ("payment_terms", "Invoices are payable within thirty days.", "no_late_payment_charge"),
        ("renewal_expiration", "This Agreement automatically renews for one year.", "missing_renewal_notice"),
        ("liability_cap", "Liability is uncapped under this Agreement.", "uncapped_liability"),
        ("governing_law", "The laws of the Cayman Islands govern this Agreement.", "unusual_governing_law"),
    ],
)
def test_found_clause_risk_rules_receive_fake_llm_rationales(monkeypatch, kind, text, rule):
    clause = make_clause(kind, text)
    flag = next(item for item in check_rules(clause) if item.rule == rule)
    monkeypatch.setattr(
        review_graph,
        "ask_structured",
        lambda messages, schema: RiskRationaleOutput(
            rationale="This clause detail is flagged for manual review."
        ),
    )

    explained = review_graph.write_rule_rationale(flag)

    assert explained.rule == rule
    assert explained.source == "rule"
    assert explained.rationale_source == "llm"
    assert explained.explanation == "This clause detail is flagged for manual review."


def test_llm_risk_flag_needs_a_real_quote(monkeypatch):
    clause = make_clause("indemnification", "Supplier shall indemnify Customer against all claims.")
    monkeypatch.setattr(review_graph, "ask_structured",
                        lambda m, s: RiskLLMOutput(concern_found=True, explanation="One-sided.", quote="NOT IN CLAUSE TEXT"))
    assert review_graph.interpret_with_llm(clause) is None
    monkeypatch.setattr(review_graph, "ask_structured",
                        lambda m, s: RiskLLMOutput(concern_found=True, explanation="One-sided.",
                                                   quote="Supplier shall indemnify Customer"))
    flag = review_graph.interpret_with_llm(clause)
    assert flag.source == "llm" and flag.evidence_chunk_id == "c1"


def test_review_endpoints(monkeypatch, contract_id):
    from fastapi.testclient import TestClient
    from app.main import app
    client = TestClient(app)

    assert client.get(f"/contracts/{contract_id}/review").status_code == 404  # nothing saved yet
    fake, _ = fake_llm_factory()
    monkeypatch.setattr(review_graph, "ask_structured", fake)
    posted = client.post(f"/contracts/{contract_id}/review")
    assert posted.status_code == 200
    assert posted.json()["any_clause_found"] is True
    saved = client.get(f"/contracts/{contract_id}/review")
    assert saved.status_code == 200
    assert saved.json()["clauses"] == posted.json()["clauses"]
    assert client.post("/contracts/" + "c" * 32 + "/review").status_code == 404
