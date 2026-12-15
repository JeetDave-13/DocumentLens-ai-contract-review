"""LangGraph workflow for answering a question about a contract.

validate_input -> route_query -> retrieve_evidence -> check_evidence
    -> generate_answer -> grounding_check -> finalize
Side paths: abstain (no evidence / cannot be grounded), retry_answer (loop, max 2 tries), errors.
"""
import logging
import re
import threading
import time
from contextvars import ContextVar
from typing import Callable

from langgraph.errors import GraphRecursionError
from langgraph.graph import END, START, StateGraph

from app.core.config import settings
from app.graphs.state import QAState
from app.llm.adapter import LLMError, ask_structured, get_usage_tracking, start_usage_tracking
from app.llm.prompts import ANSWER_PROMPT, GROUNDING_PROMPT, format_context
from app.rag.evidence import find_evidence, find_evidence_with_trace
from app.rag.quotes import quote_in_text
from app.schemas.contract import CONTRACT_ID_PATTERN
from app.schemas.question import AnswerOutput, GroundingOutput
from app.storage.metadata_store import metadata_store
from app.tools.contract_summary import contract_summary_tool
from app.tools.page_fetch import page_fetch_tool
from app.tools.runner import run_tool

logger = logging.getLogger("doclens.qa")

NOT_FOUND_TEXT = "Not found in the document."
_answer_chunk_callback: ContextVar[Callable[[str, int], None] | None] = ContextVar(
    "doclens_answer_chunk_callback",
    default=None,
)
_grounding_callback: ContextVar[Callable[[bool], None] | None] = ContextVar(
    "doclens_grounding_callback",
    default=None,
)


# ---------------------------------------------------------------- helpers
def error_update(code: str, message: str) -> dict:
    return {"status": "error", "error_code": code, "error": message}


def _closest_clauses(contract_id: str, retrieval_trace: dict) -> list[dict]:
    report = metadata_store.get_review(contract_id)
    if not report:
        return []

    scores = {
        item["chunk_id"]: item["rerank_score"]
        for item in retrieval_trace.get("reranked_top5", [])
    }
    matches = []
    for clause in report.get("clauses", []):
        chunk_id = clause.get("evidence_chunk_id")
        if not clause.get("found") or chunk_id not in scores:
            continue
        matches.append({
            "clause_type": clause["clause_type"],
            "chunk_id": chunk_id,
            "page_number": clause["page_number"],
            "score": scores[chunk_id],
            "quote": clause["clause_text"][:500],
        })
    return sorted(matches, key=lambda item: item["score"], reverse=True)[:2]


def verify_citations(raw_citations: list[dict], chunks: list[dict]) -> list[dict]:
    """Keep only citations whose chunk exists AND whose quote really appears in that chunk.
    The page number always comes from OUR chunk data, never from the model."""
    chunk_map = {chunk["chunk_id"]: chunk for chunk in chunks}
    verified = []
    seen = set()
    for citation in raw_citations:
        chunk = chunk_map.get(citation.get("chunk_id", ""))
        quote = (citation.get("quote") or "").strip()
        if chunk is None or not quote_in_text(quote, chunk["text"]):
            continue
        key = (chunk["chunk_id"], quote)
        if key in seen:
            continue
        seen.add(key)
        verified.append({"chunk_id": chunk["chunk_id"], "page_number": chunk["page_number"], "quote": quote})
    return verified


# ---------------------------------------------------------------- nodes
def validate_input(state: QAState) -> dict:
    question = re.sub(r"[\x00-\x1f\x7f]", " ", state.get("question") or "").strip()
    contract_id = state.get("contract_id") or ""

    if len(question) < 3:
        return error_update("invalid_input", "The question is too short.")
    if len(question) > settings.max_question_chars:
        return error_update("invalid_input", f"The question is longer than {settings.max_question_chars} characters.")
    if not re.fullmatch(CONTRACT_ID_PATTERN, contract_id):
        return error_update("invalid_input", "A valid contract id is required.")
    if not metadata_store.exists(contract_id):
        return error_update("invalid_input", "Contract not found.")
    return {"question": question, "attempts": 0, "status": "running", "feedback": ""}


def route_query(state: QAState) -> dict:
    """Simple rules: broad questions get more evidence; "page N" and "summary" use tools."""
    question = state["question"].lower()

    top_k = settings.top_k_default
    broad_words = ["compare", "summar", "list", "all ", "every", "overall", "explain", "difference"]
    if len(question) > 150 or any(word in question for word in broad_words):
        top_k = settings.top_k_deep

    page_match = re.search(r"\bpage\s+(\d{1,4})\b", question)
    page_number = int(page_match.group(1)) if page_match else 0
    wants_summary = any(word in question for word in ["summar", "overall", "key terms", "main risks"])
    return {"top_k": top_k, "page_number": page_number, "wants_summary": wants_summary}


def retrieve_evidence(state: QAState) -> dict:
    contract_id = state["contract_id"]
    try:
        chunks, retrieval_trace = find_evidence_with_trace(
            state["question"], contract_id, top_k=state["top_k"]
        )

        tool_chunks = []
        if state.get("page_number"):
            result = run_tool(page_fetch_tool, {"contract_id": contract_id, "page_number": state["page_number"]})
            if "error" not in result:
                tool_chunks.extend(result["chunks"])

        if state.get("wants_summary"):
            result = run_tool(contract_summary_tool, {"contract_id": contract_id})
            if "error" not in result:
                for clause in result["report"]["clauses"]:
                    if clause["found"] and clause["evidence_chunk_id"]:
                        chunk = metadata_store.get_chunk(contract_id, clause["evidence_chunk_id"])
                        if chunk:
                            tool_chunks.append(chunk)
    except Exception as error:
        logger.error("Retrieval failed (%s)", type(error).__name__)
        return error_update("internal", "Searching the contract failed.")

    # Chunks that came from tools count as evidence because the user asked for that page / summary.
    # This is also true when normal retrieval found the same chunk with a low score.
    tool_ids = {chunk["chunk_id"] for chunk in tool_chunks}
    merged = []
    seen = set()
    for chunk in chunks:
        item = dict(chunk)
        if chunk["chunk_id"] in tool_ids:
            item["from_tool"] = True
        seen.add(chunk["chunk_id"])
        merged.append(item)
    for chunk in tool_chunks:
        if chunk["chunk_id"] not in seen:
            seen.add(chunk["chunk_id"])
            item = dict(chunk)
            item["from_tool"] = True
            merged.append(item)
    return {
        "retrieved_chunks": merged[: settings.max_evidence_chunks],
        "retrieval_trace": retrieval_trace,
        "closest_clauses": _closest_clauses(contract_id, retrieval_trace),
    }


def check_evidence(state: QAState) -> dict:
    strong = [c for c in state["retrieved_chunks"] if c.get("passes_threshold") or c.get("from_tool")]
    # Weak chunks are dropped: the LLM only sees chunks that count as evidence
    trace = dict(state.get("retrieval_trace", {}))
    gate = dict(trace.get("evidence_gate", {}))
    accepted_ids = {chunk["chunk_id"] for chunk in strong}
    gate["accepted_chunk_ids"] = sorted(accepted_ids)
    gate["rejected_chunk_ids"] = sorted(
        chunk["chunk_id"] for chunk in state["retrieved_chunks"]
        if chunk["chunk_id"] not in accepted_ids
    )
    gate["passed"] = bool(strong)
    trace["evidence_gate"] = gate
    return {
        "retrieved_chunks": strong,
        "has_evidence": len(strong) > 0,
        "retrieval_trace": trace,
    }


def generate_answer(state: QAState) -> dict:
    attempts = state.get("attempts", 0) + 1
    feedback = state.get("feedback", "")
    feedback_text = f"Note about your previous attempt: {feedback}\n\n" if feedback else ""

    messages = ANSWER_PROMPT.format_messages(
        question=state["question"],
        context=format_context(state["retrieved_chunks"]),
        feedback=feedback_text,
    )
    try:
        result = ask_structured(messages, AnswerOutput)
    except LLMError as error:
        return {"attempts": attempts, **error_update("llm_unavailable", str(error))}

    answer = result.answer.strip()
    stream_answer = _answer_chunk_callback.get()
    if answer and stream_answer:
        stream_answer(answer, attempts)
    return {
        "attempts": attempts,
        "answer": answer,
        "answer_found": result.found and len(answer) > 0,
        "raw_citations": [citation.model_dump() for citation in result.citations],
    }


def grounding_check(state: QAState) -> dict:
    chunks = state["retrieved_chunks"]

    # Step 1 (no LLM): every citation must be a real quote from a retrieved chunk
    verified = verify_citations(state.get("raw_citations", []), chunks)
    if not verified:
        grounding_callback = _grounding_callback.get()
        if grounding_callback:
            grounding_callback(False)
        return {"grounded": False, "citations": [],
                "feedback": "Your citations were missing, or the quotes were not copied exactly from the evidence."}

    # Step 2 (LLM): is every claim in the answer supported by the evidence?
    messages = GROUNDING_PROMPT.format_messages(
        question=state["question"], answer=state["answer"], context=format_context(chunks)
    )
    try:
        check = ask_structured(messages, GroundingOutput)
    except LLMError as error:
        return error_update("llm_unavailable", str(error))

    if check.supported:
        grounding_callback = _grounding_callback.get()
        if grounding_callback:
            grounding_callback(True)
        return {"grounded": True, "citations": verified, "feedback": ""}
    grounding_callback = _grounding_callback.get()
    if grounding_callback:
        grounding_callback(False)
    claims = "; ".join(check.unsupported_claims)[:500]
    return {"grounded": False, "citations": [],
            "feedback": f"These claims are not supported by the evidence: {claims}. Remove them."}


def retry_answer(state: QAState) -> dict:
    """Clear the failed answer. generate_answer runs again and sees the feedback."""
    return {"answer": "", "citations": [], "answer_found": False, "raw_citations": []}


def abstain(state: QAState) -> dict:
    if not state.get("has_evidence"):
        reason = "No passage in the contract was relevant enough to answer this question."
    else:
        reason = "An answer could not be fully supported by the contract text."
    return {"status": "abstained", "answer": NOT_FOUND_TEXT, "citations": [], "grounded": False, "reason": reason}


def finalize(state: QAState) -> dict:
    if state.get("status") == "error":
        return {"answer": "", "citations": [], "grounded": False}
    if state.get("status") == "abstained":
        return {}
    return {"status": "answered"}


def _tracked_node(label: str, node):
    def tracked(state: QAState) -> dict:
        before = get_usage_tracking()
        started = time.perf_counter()
        update = node(state)
        elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
        after = get_usage_tracking()
        timeline = list(state.get("run_timeline", []))
        trace = update.get("retrieval_trace", state.get("retrieval_trace", {}))
        stage_timings = trace.get("timings_ms", {}) if label == "Retrieve" else {}
        stage_labels = {
            "bm25": "BM25 retrieve",
            "vector": "Vector retrieve",
            "fusion": "RRF fusion",
            "rerank": "Cross-encoder rerank",
        }
        measured_stages = 0.0
        for stage, stage_label in stage_labels.items():
            if stage in stage_timings:
                latency = stage_timings[stage]
                measured_stages += latency
                timeline.append({
                    "node": stage_label,
                    "latency_ms": latency,
                    "input_tokens": 0,
                    "output_tokens": 0,
                    "total_tokens": 0,
                    "llm_calls": 0,
                })
        timeline_label = label
        if label == "Retrieve":
            timeline_label = "Evidence/tool merge"
            elapsed_ms = round(max(0.0, elapsed_ms - measured_stages), 2)
        timeline.append({
            "node": timeline_label,
            "latency_ms": elapsed_ms,
            "input_tokens": max(0, after["input_tokens"] - before["input_tokens"]),
            "output_tokens": max(0, after["output_tokens"] - before["output_tokens"]),
            "total_tokens": max(0, after["total_tokens"] - before["total_tokens"]),
            "llm_calls": max(0, after["llm_calls"] - before["llm_calls"]),
            "attempt": update.get("attempts", state.get("attempts", 0)) or None,
        })
        return {**update, "run_timeline": timeline}

    return tracked


# ---------------------------------------------------------------- routing functions
def after_validate(state: QAState) -> str:
    return "finalize" if state.get("status") == "error" else "route_query"


def after_retrieve(state: QAState) -> str:
    return "finalize" if state.get("status") == "error" else "check_evidence"


def after_check_evidence(state: QAState) -> str:
    return "generate_answer" if state["has_evidence"] else "abstain"


def after_generate(state: QAState) -> str:
    if state.get("status") == "error":
        return "finalize"
    return "grounding_check" if state["answer_found"] else "abstain"


def after_grounding(state: QAState) -> str:
    if state.get("status") == "error":
        return "finalize"
    if state["grounded"]:
        return "finalize"
    if state["attempts"] < settings.max_answer_attempts:
        return "retry_answer"  # loop back, but never more than max_answer_attempts
    return "abstain"


# ---------------------------------------------------------------- build the graph
def build_qa_graph():
    graph = StateGraph(QAState)
    graph.add_node("validate_input", _tracked_node("Validate", validate_input))
    graph.add_node("route_query", _tracked_node("Route", route_query))
    graph.add_node("retrieve_evidence", _tracked_node("Retrieve", retrieve_evidence))
    graph.add_node("check_evidence", _tracked_node("Evidence gate", check_evidence))
    graph.add_node("generate_answer", _tracked_node("Generate", generate_answer))
    graph.add_node("grounding_check", _tracked_node("Grounding check", grounding_check))
    graph.add_node("retry_answer", _tracked_node("Retry", retry_answer))
    graph.add_node("abstain", _tracked_node("Abstain", abstain))
    graph.add_node("finalize", _tracked_node("Finalize", finalize))

    graph.add_edge(START, "validate_input")
    graph.add_conditional_edges("validate_input", after_validate, ["route_query", "finalize"])
    graph.add_edge("route_query", "retrieve_evidence")
    graph.add_conditional_edges("retrieve_evidence", after_retrieve, ["check_evidence", "finalize"])
    graph.add_conditional_edges("check_evidence", after_check_evidence, ["generate_answer", "abstain"])
    graph.add_conditional_edges("generate_answer", after_generate, ["grounding_check", "abstain", "finalize"])
    graph.add_conditional_edges("grounding_check", after_grounding, ["finalize", "retry_answer", "abstain"])
    graph.add_edge("retry_answer", "generate_answer")
    graph.add_edge("abstain", "finalize")
    graph.add_edge("finalize", END)
    return graph.compile()


_compiled_graph = None
_graph_lock = threading.Lock()


def run_qa(
    question: str,
    contract_id: str,
    on_answer_chunk: Callable[[str, int], None] | None = None,
    on_grounding: Callable[[bool], None] | None = None,
) -> dict:
    """Run the workflow and return the final state."""
    global _compiled_graph
    with _graph_lock:
        if _compiled_graph is None:
            _compiled_graph = build_qa_graph()

    start_usage_tracking()
    answer_callback_token = _answer_chunk_callback.set(on_answer_chunk)
    grounding_callback_token = _grounding_callback.set(on_grounding)
    start_state = {
        "question": question,
        "contract_id": contract_id,
        "attempts": 0,
        "status": "running",
        "run_timeline": [],
    }
    try:
        # recursion_limit is a hard stop: the graph can never loop forever
        result = _compiled_graph.invoke(start_state, config={"recursion_limit": settings.recursion_limit})
        result["token_usage"] = get_usage_tracking()
        return result
    except GraphRecursionError:
        logger.error("QA graph hit the recursion limit")
        return {**start_state, **error_update("internal", "The workflow did not finish."),
                "answer": "", "citations": [], "grounded": False, "token_usage": get_usage_tracking()}
    finally:
        _answer_chunk_callback.reset(answer_callback_token)
        _grounding_callback.reset(grounding_callback_token)
