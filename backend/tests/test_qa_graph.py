"""Q&A graph tests. The LLM is replaced by a fake that returns prepared answers."""
from app.graphs import qa_graph
from app.llm.adapter import LLMError
from app.rag.quotes import quote_in_text
from app.schemas.question import AnswerOutput, GroundingOutput, LLMCitation

GOOD_QUOTE = "governed by the laws of the State of Delaware"


class FakeLLM:
    """Returns prepared outputs in order and counts the calls."""

    def __init__(self, outputs):
        self.outputs = list(outputs)
        self.calls = 0

    def __call__(self, messages, schema):
        self.calls += 1
        output = self.outputs.pop(0)
        if isinstance(output, Exception):
            raise output
        assert isinstance(output, schema)
        return output


def answer_with(chunk_id, quote=GOOD_QUOTE, found=True):
    return AnswerOutput(found=found, answer="Delaware law applies." if found else "",
                        citations=[LLMCitation(chunk_id=chunk_id, quote=quote)] if found else [])


def grounded(value=True):
    return GroundingOutput(supported=value, unsupported_claims=[] if value else ["Delaware law applies"])


def find_governing_chunk_id(contract_id):
    chunks = qa_graph.find_evidence("governing law Delaware", contract_id, top_k=3)
    return next(chunk["chunk_id"] for chunk in chunks if "Delaware" in chunk["text"])


def test_grounded_answer_has_verified_citation_and_page(monkeypatch, contract_id):
    chunk_id = find_governing_chunk_id(contract_id)
    fake = FakeLLM([answer_with(chunk_id), grounded(True)])
    monkeypatch.setattr(qa_graph, "ask_structured", fake)

    state = qa_graph.run_qa("Which law governs this agreement? Delaware governing law", contract_id)

    assert state["status"] == "answered"
    assert state["grounded"] is True
    assert state["attempts"] == 1
    assert state["citations"][0]["chunk_id"] == chunk_id
    assert state["citations"][0]["page_number"] == 1
    assert state["retrieval_trace"]["bm25"]
    assert state["retrieval_trace"]["vector"]
    assert state["retrieval_trace"]["fused"]
    assert state["retrieval_trace"]["reranked_top5"]
    assert state["retrieval_trace"]["evidence_gate"]["passed"] is True
    timeline_nodes = {entry["node"] for entry in state["run_timeline"]}
    assert {
        "Validate",
        "Route",
        "BM25 retrieve",
        "Vector retrieve",
        "RRF fusion",
        "Cross-encoder rerank",
        "Evidence gate",
        "Generate",
        "Grounding check",
        "Finalize",
    } <= timeline_nodes
    assert fake.calls == 2


def test_abstains_without_calling_llm_when_no_evidence(monkeypatch, contract_id):
    fake = FakeLLM([])
    monkeypatch.setattr(qa_graph, "ask_structured", fake)

    state = qa_graph.run_qa("quantum spaceship propulsion systems", contract_id)

    assert state["status"] == "abstained"
    assert state["answer"] == "Not found in the document."
    assert state["citations"] == []
    gate = state["retrieval_trace"]["evidence_gate"]
    assert gate["passed"] is False
    assert gate["best_score"] < gate["threshold"]
    assert fake.calls == 0  # the LLM was never asked, so it could not invent anything


def test_abstains_when_model_says_not_found(monkeypatch, contract_id):
    fake = FakeLLM([answer_with("x", found=False)])
    monkeypatch.setattr(qa_graph, "ask_structured", fake)
    state = qa_graph.run_qa("governing law Delaware", contract_id)
    assert state["status"] == "abstained"


def test_invented_quote_is_rejected_then_retry_succeeds(monkeypatch, contract_id):
    chunk_id = find_governing_chunk_id(contract_id)
    fake = FakeLLM([
        answer_with(chunk_id, quote="This contract is governed by the laws of Mars"),  # invented quote
        answer_with(chunk_id),  # second attempt is correct
        grounded(True),
    ])
    monkeypatch.setattr(qa_graph, "ask_structured", fake)

    state = qa_graph.run_qa("governing law Delaware", contract_id)

    assert state["status"] == "answered"
    assert state["attempts"] == 2
    assert fake.calls == 3  # 2 generations + 1 grounding call (first attempt failed before the LLM check)


def test_invented_chunk_id_is_not_cited(monkeypatch, contract_id):
    fake = FakeLLM([answer_with("fake_chunk_id"), answer_with("fake_chunk_id")])
    monkeypatch.setattr(qa_graph, "ask_structured", fake)
    state = qa_graph.run_qa("governing law Delaware", contract_id)
    assert state["status"] == "abstained"
    assert state["citations"] == []


def test_loop_stops_after_max_attempts(monkeypatch, contract_id):
    chunk_id = find_governing_chunk_id(contract_id)
    # The grounding check always fails
    fake = FakeLLM([answer_with(chunk_id), grounded(False), answer_with(chunk_id), grounded(False),
                    answer_with(chunk_id), grounded(False)])  # the third pair must never be used
    monkeypatch.setattr(qa_graph, "ask_structured", fake)

    state = qa_graph.run_qa("governing law Delaware", contract_id)

    assert state["status"] == "abstained"
    assert state["attempts"] == 2
    assert fake.calls == 4


def test_llm_failure_gives_error_status_without_details(monkeypatch, contract_id):
    fake = FakeLLM([LLMError("The gemini request failed (RuntimeError)")])
    monkeypatch.setattr(qa_graph, "ask_structured", fake)
    state = qa_graph.run_qa("governing law Delaware", contract_id)
    assert state["status"] == "error"
    assert state["error_code"] == "llm_unavailable"
    assert state["answer"] == ""


def test_input_validation(monkeypatch):
    monkeypatch.setattr(qa_graph, "ask_structured", FakeLLM([]))
    assert qa_graph.run_qa("hi", "a" * 32)["error_code"] == "invalid_input"
    assert qa_graph.run_qa("x" * 10000, "a" * 32)["status"] == "error"
    assert qa_graph.run_qa("What is the term?", "../../etc")["status"] == "error"
    assert qa_graph.run_qa("What is the term?", "a" * 32)["error"] == "Contract not found."


def test_page_question_uses_page_tool(monkeypatch, contract_id):
    chunk_ids_seen = {}

    def fake_llm(messages, schema):
        if schema is AnswerOutput:
            text = messages[-1].content
            quote = "Either party may terminate this Agreement for convenience"
            # cite the chunk that really contains the quote
            chunk_id = next(part.split(" |")[0] for part in text.split("[chunk_id: ")[1:] if quote_in_text(quote, part))
            chunk_ids_seen["text"] = text
            return answer_with(chunk_id, quote=quote)
        return grounded(True)

    monkeypatch.setattr(qa_graph, "ask_structured", fake_llm)
    state = qa_graph.run_qa("What does page 2 say about termination?", contract_id)
    assert state["status"] == "answered"
    assert state["citations"][0]["page_number"] == 2


def test_recursion_limit_returns_error_instead_of_looping(monkeypatch, contract_id):
    from app.core.config import settings
    monkeypatch.setattr(settings, "recursion_limit", 3)
    monkeypatch.setattr(qa_graph, "ask_structured", FakeLLM([]))
    state = qa_graph.run_qa("governing law Delaware", contract_id)
    assert state["status"] == "error"


def test_ask_endpoint_maps_statuses(monkeypatch, contract_id):
    from fastapi.testclient import TestClient
    from app.main import app
    client = TestClient(app)

    chunk_id = find_governing_chunk_id(contract_id)
    monkeypatch.setattr(qa_graph, "ask_structured", FakeLLM([answer_with(chunk_id), grounded(True)]))
    ok = client.post(f"/contracts/{contract_id}/ask", json={"question": "governing law Delaware"})
    assert ok.status_code == 200 and ok.json()["status"] == "answered"
    assert "not legal advice" in ok.json()["disclaimer"]

    monkeypatch.setattr(qa_graph, "ask_structured", FakeLLM([LLMError("x")]))
    down = client.post(f"/contracts/{contract_id}/ask", json={"question": "governing law Delaware"})
    assert down.status_code == 503

    assert client.post(f"/contracts/{contract_id}/ask", json={"question": "a"}).status_code == 422
    assert client.post("/contracts/" + "b" * 32 + "/ask", json={"question": "valid question"}).status_code == 404


def test_ask_stream_emits_answer_grounding_and_final_response(monkeypatch, contract_id):
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    chunk_id = find_governing_chunk_id(contract_id)
    monkeypatch.setattr(qa_graph, "ask_structured", FakeLLM([answer_with(chunk_id), grounded(True)]))

    response = client.post(
        f"/contracts/{contract_id}/ask/stream",
        json={"question": "Which law governs this agreement?"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events = [part for part in response.text.split("\n\n") if part.strip()]
    names = [part.splitlines()[0].removeprefix("event: ") for part in events]
    assert "answer_delta" in names
    assert "grounding_result" in names
    assert names[-1] == "qa_result"
    assert '"grounded": true' in events[names.index("grounding_result")]
    assert '"status": "answered"' in events[-1]


def test_ask_stream_resets_a_rejected_attempt_before_retry(monkeypatch, contract_id):
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    chunk_id = find_governing_chunk_id(contract_id)
    monkeypatch.setattr(
        qa_graph,
        "ask_structured",
        FakeLLM([
            answer_with(chunk_id, quote="This quote is not in the chunk"),
            answer_with(chunk_id),
            grounded(True),
        ]),
    )

    response = client.post(
        f"/contracts/{contract_id}/ask/stream",
        json={"question": "Which law governs this agreement?"},
    )

    events = [part for part in response.text.split("\n\n") if part.strip()]
    names = [part.splitlines()[0].removeprefix("event: ") for part in events]
    assert response.status_code == 200
    assert names.index("answer_reset") > names.index("grounding_result")
    assert names[-1] == "qa_result"


def test_qa_history_is_saved_and_returned(monkeypatch, contract_id):
    from fastapi.testclient import TestClient
    from app.main import app
    client = TestClient(app)

    empty = client.get(f"/contracts/{contract_id}/questions")
    assert empty.status_code == 200
    assert empty.json()["total"] == 0

    chunk_id = find_governing_chunk_id(contract_id)
    monkeypatch.setattr(qa_graph, "ask_structured", FakeLLM([answer_with(chunk_id), grounded(True)]))
    asked = client.post(f"/contracts/{contract_id}/ask", json={"question": "governing law Delaware"})
    assert asked.status_code == 200
    assert "token_usage" in asked.json()

    history = client.get(f"/contracts/{contract_id}/questions")
    assert history.status_code == 200
    data = history.json()
    assert data["total"] == 1
    assert data["items"][0]["question"] == "governing law Delaware"
    assert data["items"][0]["status"] == "answered"
    assert data["items"][0]["run_id"] == asked.json()["run_id"]
    assert data["items"][0]["retrieval_trace"]["evidence_gate"]["passed"] is True
    assert client.get("/contracts/" + "b" * 32 + "/questions").status_code == 404


def test_qa_feedback_is_saved_and_counts_are_returned(monkeypatch, contract_id):
    from fastapi.testclient import TestClient
    from app.main import app

    client = TestClient(app)
    chunk_id = find_governing_chunk_id(contract_id)
    monkeypatch.setattr(qa_graph, "ask_structured", FakeLLM([answer_with(chunk_id), grounded(True)]))
    asked = client.post(
        f"/contracts/{contract_id}/ask",
        json={"question": "governing law Delaware"},
    )
    run_id = asked.json()["run_id"]
    saved = client.post(
        f"/contracts/{contract_id}/questions/{run_id}/feedback",
        json={"vote": "down", "comment": "Citation did not answer my wording."},
    )
    assert saved.status_code == 200
    assert saved.json()["feedback_counts"] == {"up": 0, "down": 1, "total": 1}

    history = client.get(f"/contracts/{contract_id}/questions").json()
    assert history["items"][0]["feedback_vote"] == "down"
    assert history["items"][0]["feedback_comment"] == "Citation did not answer my wording."
    assert history["feedback_counts"]["total"] == 1
