"""LangGraph workflow that extracts clauses and flags risks.

load_contract_chunks
    -> extract_one_clause  (runs once PER clause type, in parallel, using Send)
    -> validate_clauses    (checks every result, retries an invalid one once)
    -> score_risks         (fixed rubric + a little LLM interpretation)
    -> assemble_report
It is one workflow with parallel steps, not a group of separate "agents".
"""
import logging
import threading
from datetime import datetime, timezone

from langgraph.errors import GraphRecursionError
from langgraph.graph import END, START, StateGraph
from langgraph.types import Send
from pydantic import ValidationError

from app.core.config import settings
from app.graphs.state import ReviewState
from app.llm.adapter import LLMError, ask_structured, get_usage_tracking, start_usage_tracking
from app.llm.prompts import CLAUSE_PROMPT, RISK_PROMPT, RISK_RATIONALE_PROMPT, format_context
from app.rag.quotes import quote_in_text
from app.schemas.clauses import (CLAUSE_DEFINITIONS, ClauseLLMOutput, ExtractedClause,
                                 ReviewReport, RiskFlag, RiskLLMOutput)
from app.schemas.clauses import RiskRationaleOutput
from app.services.risk_rubric import check_rules, sort_flags
from app.storage.metadata_store import metadata_store
from app.tools.clause_lookup import clause_lookup_tool
from app.tools.runner import run_tool

logger = logging.getLogger("doclens.review")

# Only these clause types need the LLM to interpret the text (rules cannot judge "one-sided")
LLM_RISK_TYPES = ["indemnification", "non_compete"]


# ---------------------------------------------------------------- extraction helpers
def call_clause_llm(clause_type: str, chunks: list[dict], feedback: str = "") -> dict | None:
    """Ask the LLM to extract one clause. Returns a dict, or None if the LLM is unavailable."""
    feedback_text = f"Note about your previous attempt: {feedback}\n\n" if feedback else ""
    messages = CLAUSE_PROMPT.format_messages(
        clause_type=clause_type,
        description=CLAUSE_DEFINITIONS[clause_type],
        context=format_context(chunks),
        feedback=feedback_text,
    )
    try:
        return ask_structured(messages, ClauseLLMOutput).model_dump()
    except LLMError:
        return None


def extract_raw(contract_id: str, clause_type: str) -> dict:
    """Step 1 for one clause: find evidence with the tool, then ask the LLM."""
    raw = {"clause_type": clause_type, "chunks": [], "llm": None, "llm_failed": False}
    result = run_tool(clause_lookup_tool, {"contract_id": contract_id, "clause_type": clause_type, "top_k": 3})
    if "error" in result or not result["chunks"]:
        return raw  # nothing relevant was retrieved: the clause counts as "not found"

    raw["chunks"] = result["chunks"]
    raw["llm"] = call_clause_llm(clause_type, raw["chunks"])
    raw["llm_failed"] = raw["llm"] is None
    return raw


def build_clause(raw: dict) -> tuple[ExtractedClause | None, str]:
    """Turn a raw result into a validated ExtractedClause.
    Returns (clause, "") if fine, or (None, problem) if the LLM output is invalid."""
    clause_type = raw["clause_type"]

    if not raw["chunks"]:
        return ExtractedClause(clause_type=clause_type, found=False, confidence=1.0,
                               note="No relevant text was retrieved"), ""
    if raw["llm_failed"] or raw["llm"] is None:
        return ExtractedClause(clause_type=clause_type, found=False, confidence=0.0,
                               note="Extraction failed because the language model was unavailable"), ""

    output = raw["llm"]
    if not output["found"]:
        confidence = min(max(float(output["confidence"]), 0.0), 1.0)
        return ExtractedClause(clause_type=clause_type, found=False, confidence=confidence,
                               note="The retrieved text does not contain this clause"), ""

    # The model says it found the clause. Check it against our own data.
    chunk_map = {chunk["chunk_id"]: chunk for chunk in raw["chunks"]}
    chunk = chunk_map.get(output["evidence_chunk_id"])
    if chunk is None:
        return None, "evidence_chunk_id was not one of the chunk ids shown in the evidence"
    if not quote_in_text(output["clause_text"], chunk["text"]):
        return None, "clause_text was not copied word for word from the chunk"

    try:
        clause = ExtractedClause(
            clause_type=clause_type,
            clause_text=output["clause_text"].strip(),
            page_number=chunk["page_number"],  # page number comes from our data
            evidence_chunk_id=chunk["chunk_id"],
            found=True,
            confidence=min(max(float(output["confidence"]), 0.0), 1.0),
        )
    except ValidationError:
        return None, "the extracted clause did not match the schema"
    return clause, ""


def validate_one(raw: dict) -> ExtractedClause:
    """Validate a raw result. If it is invalid, retry the LLM ONE time."""
    clause, problem = build_clause(raw)
    if clause is not None:
        return clause

    retry_output = call_clause_llm(raw["clause_type"], raw["chunks"], feedback=f"Problem: {problem}. Fix it.")
    raw_retry = {**raw, "llm": retry_output, "llm_failed": retry_output is None}
    clause, problem = build_clause(raw_retry)
    if clause is not None:
        return clause

    return ExtractedClause(clause_type=raw["clause_type"], found=False, confidence=0.0,
                           note="Extraction could not be validated after one retry")


def extract_single_clause(contract_id: str, clause_type: str) -> ExtractedClause:
    """Extract + validate one clause. Used by the evaluation script."""
    return validate_one(extract_raw(contract_id, clause_type))


# ---------------------------------------------------------------- nodes
def load_contract_chunks(state: ReviewState) -> dict:
    contract_id = state["contract_id"]
    if not metadata_store.exists(contract_id) or not metadata_store.get_chunks(contract_id):
        return {"status": "error", "error": "Contract not found or has no text"}
    return {"clause_types": list(CLAUSE_DEFINITIONS), "raw_clauses": [], "status": "running"}


def extract_clauses(state: ReviewState):
    """Fan-out: one parallel extract_one_clause task per clause type."""
    if state.get("status") == "error":
        return END
    return [Send("extract_one_clause", {"contract_id": state["contract_id"], "clause_type": clause_type})
            for clause_type in state["clause_types"]]


def extract_one_clause(task: dict) -> dict:
    """Runs once per clause type (several at the same time)."""
    return {"raw_clauses": [extract_raw(task["contract_id"], task["clause_type"])]}


def validate_clauses(state: ReviewState) -> dict:
    by_type = {raw["clause_type"]: raw for raw in state["raw_clauses"]}
    clauses = []
    for clause_type in CLAUSE_DEFINITIONS:  # fixed order, because parallel results arrive in any order
        raw = by_type.get(clause_type)
        if raw is None:
            raw = {"clause_type": clause_type, "chunks": [], "llm": None, "llm_failed": False}
        clauses.append(validate_one(raw).model_dump())
    return {"clauses": clauses}


def interpret_with_llm(clause: ExtractedClause) -> RiskFlag | None:
    """Ask the LLM about risks in text that fixed rules cannot judge."""
    messages = RISK_PROMPT.format_messages(clause_type=clause.clause_type, clause_text=clause.clause_text)
    result = ask_structured(messages, RiskLLMOutput)
    if not result.concern_found:
        return None
    # The quote must really be inside the clause, otherwise we ignore the answer
    if not quote_in_text(result.quote, clause.clause_text):
        return None
    return RiskFlag(
        clause_type=clause.clause_type,
        risk_name="Possible concern in wording",
        severity="medium",
        explanation=result.explanation.strip() + " This is a possible risk, not legal advice.",
        evidence_chunk_id=clause.evidence_chunk_id,
        page_number=clause.page_number,
        evidence_quote=result.quote.strip(),
        source="llm",
        rationale_source="llm",
    )


def write_rule_rationale(flag: RiskFlag) -> RiskFlag:
    """Ask the LLM for a one-sentence rationale without letting it select the rule."""
    messages = RISK_RATIONALE_PROMPT.format_messages(
        clause_type=flag.clause_type,
        rule_name=flag.rule,
        rule_description=flag.explanation,
        clause_text=flag.evidence_quote,
    )
    result = ask_structured(messages, RiskRationaleOutput)
    rationale = result.rationale.strip()
    if not rationale:
        raise LLMError("The model returned an empty risk rationale")
    return flag.model_copy(update={"explanation": rationale, "rationale_source": "llm"})


def score_risks(state: ReviewState) -> dict:
    flags: list[RiskFlag] = []
    warnings: list[str] = []
    for clause_data in state["clauses"]:
        clause = ExtractedClause(**clause_data)
        clause_flags = check_rules(clause)
        if clause.found:
            for index, flag in enumerate(clause_flags):
                if flag.rule == "missing_clause":
                    continue
                try:
                    clause_flags[index] = write_rule_rationale(flag)
                except LLMError:
                    warnings.append(
                        f"{clause.clause_type}: rationale unavailable for rule {flag.rule}"
                    )
        flags.extend(clause_flags)
        if clause.note.startswith("Extraction"):
            warnings.append(f"{clause.clause_type}: {clause.note}")
        if clause.found and clause.clause_type in LLM_RISK_TYPES:
            try:
                flag = interpret_with_llm(clause)
            except LLMError:
                warnings.append(f"{clause.clause_type}: wording check skipped (language model unavailable)")
                continue
            if flag is not None:
                flags.append(flag)
    return {"risk_flags": [flag.model_dump() for flag in sort_flags(flags)], "warnings": warnings}


def assemble_report(state: ReviewState) -> dict:
    report = ReviewReport(
        contract_id=state["contract_id"],
        generated_at=datetime.now(timezone.utc).isoformat(),
        clauses=[ExtractedClause(**c) for c in state["clauses"]],
        risk_flags=[RiskFlag(**f) for f in state["risk_flags"]],
        any_clause_found=any(clause["found"] for clause in state["clauses"]),
        warnings=state.get("warnings", []),
    )
    return {"report": report.model_dump(mode="json"), "status": "done"}


# ---------------------------------------------------------------- build the graph
def build_review_graph():
    graph = StateGraph(ReviewState)
    graph.add_node("load_contract_chunks", load_contract_chunks)
    graph.add_node("extract_one_clause", extract_one_clause)
    graph.add_node("validate_clauses", validate_clauses)
    graph.add_node("score_risks", score_risks)
    graph.add_node("assemble_report", assemble_report)

    graph.add_edge(START, "load_contract_chunks")
    graph.add_conditional_edges("load_contract_chunks", extract_clauses, ["extract_one_clause", END])
    graph.add_edge("extract_one_clause", "validate_clauses")  # waits until all parallel tasks finish
    graph.add_edge("validate_clauses", "score_risks")
    graph.add_edge("score_risks", "assemble_report")
    graph.add_edge("assemble_report", END)
    return graph.compile()


_compiled_graph = None
_graph_lock = threading.Lock()


def run_review(contract_id: str) -> dict:
    """Run the review and return the final state (state["report"] is the result)."""
    global _compiled_graph
    with _graph_lock:
        if _compiled_graph is None:
            _compiled_graph = build_review_graph()
    config = {"recursion_limit": settings.recursion_limit, "max_concurrency": settings.review_max_concurrency}
    start_usage_tracking()
    try:
        result = _compiled_graph.invoke({"contract_id": contract_id, "status": "running"}, config=config)
        if isinstance(result.get("report"), dict):
            result["report"]["token_usage"] = get_usage_tracking()
        return result
    except GraphRecursionError:
        logger.error("Review graph hit the recursion limit")
        return {"contract_id": contract_id, "status": "error", "error": "The workflow did not finish."}
