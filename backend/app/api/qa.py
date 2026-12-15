"""Endpoints: ask a question about a contract, and read Q&A history."""
import json
import logging
import queue
import threading
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from app.core.security import get_current_user
from app.graphs.qa_graph import run_qa
from app.schemas.contract import ContractId
from app.schemas.question import (
    AskRequest,
    AskResponse,
    QAFeedbackRequest,
    QAFeedbackResponse,
    QAHistoryResponse,
)
from app.storage.metadata_store import metadata_store
from app.storage.qa_store import qa_store

router = APIRouter(prefix="/contracts", tags=["question answering"])
logger = logging.getLogger("doclens.qa.api")


def _response_data(contract_id: str, state: dict) -> dict:
    return {
        "contract_id": contract_id,
        "question": state["question"],
        "status": state["status"],
        "answer": state.get("answer", ""),
        "citations": state.get("citations", []),
        "grounded": state.get("grounded", False),
        "attempts": state.get("attempts", 0),
        "reason": state.get("reason", ""),
        "token_usage": state.get("token_usage", {}),
        "retrieval_trace": state.get("retrieval_trace", {}),
        "closest_clauses": state.get("closest_clauses", []),
        "run_timeline": state.get("run_timeline", []),
    }


def _persist_qa_response(contract_id: str, user_id: str, state: dict) -> dict:
    response_data = _response_data(contract_id, state)
    created_at = datetime.now(timezone.utc).isoformat()
    run_id = qa_store.save_run(contract_id, user_id, {**response_data, "created_at": created_at})
    response_data["run_id"] = run_id
    metadata_store.save_qa_record(
        contract_id,
        {
            **response_data,
            "created_at": created_at,
        },
        user_id,
    )
    return response_data


def _raise_graph_error(state: dict) -> None:
    if state.get("status") != "error":
        return
    code = state.get("error_code")
    if code == "invalid_input":
        raise HTTPException(status_code=400, detail=state.get("error", "Invalid input"))
    if code == "llm_unavailable":
        raise HTTPException(status_code=503, detail="The language model is temporarily unavailable. Try again later.")
    raise HTTPException(status_code=500, detail="The question could not be processed")


def _sse_message(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

@router.post("/{contract_id}/ask", response_model=AskResponse)
def ask_question(
    contract_id: ContractId,
    request: AskRequest,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]
    if not metadata_store.contract_belongs_to_user(contract_id, user_id):
        raise HTTPException(status_code=404, detail="Contract not found")

    state = run_qa(request.question, contract_id)
    _raise_graph_error(state)
    return _persist_qa_response(contract_id, user_id, state)


@router.post("/{contract_id}/ask/stream")
def ask_question_stream(
    contract_id: ContractId,
    request: AskRequest,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]
    if not metadata_store.contract_belongs_to_user(contract_id, user_id):
        raise HTTPException(status_code=404, detail="Contract not found")

    def event_stream():
        events: queue.Queue[tuple[str, dict] | None] = queue.Queue()
        last_attempt = 0

        def stream_answer(answer: str, attempt: int) -> None:
            nonlocal last_attempt
            if attempt > last_attempt and last_attempt > 0:
                events.put(("answer_reset", {}))
            last_attempt = attempt
            for offset in range(0, len(answer), 40):
                events.put(("answer_delta", {"text": answer[offset : offset + 40]}))

        def stream_grounding(grounded: bool) -> None:
            events.put(("grounding_result", {"grounded": grounded}))

        def execute_question() -> None:
            try:
                state = run_qa(
                    request.question,
                    contract_id,
                    on_answer_chunk=stream_answer,
                    on_grounding=stream_grounding,
                )
                if state.get("status") == "error":
                    if state.get("error_code") == "llm_unavailable":
                        message = "The language model is temporarily unavailable. Try again later."
                        status_code = 503
                    elif state.get("error_code") == "invalid_input":
                        message = state.get("error", "Invalid input")
                        status_code = 400
                    else:
                        message = "The question could not be processed."
                        status_code = 500
                    events.put(("error", {"message": message, "status": status_code}))
                    return
                events.put(("qa_result", _persist_qa_response(contract_id, user_id, state)))
            except Exception as error:
                logger.error("Streaming QA failed (%s)", type(error).__name__)
                events.put(("error", {"message": "The question could not be processed.", "status": 500}))
            finally:
                events.put(None)

        threading.Thread(target=execute_question, daemon=True).start()
        while True:
            item = events.get()
            if item is None:
                break
            yield _sse_message(item[0], item[1])

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/{contract_id}/questions", response_model=QAHistoryResponse)
def get_question_history(
    contract_id: ContractId,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]
    if not metadata_store.contract_belongs_to_user(contract_id, user_id):
        raise HTTPException(status_code=404, detail="Contract not found")
    items = metadata_store.get_qa_history(contract_id, user_id)
    feedback, feedback_counts = qa_store.get_feedback(contract_id, user_id)
    for item in items:
        item_feedback = feedback.get(item.get("run_id"))
        item["feedback_vote"] = item_feedback["vote"] if item_feedback else None
        item["feedback_comment"] = item_feedback["comment"] if item_feedback else None
    return {
        "contract_id": contract_id,
        "total": len(items),
        "items": items,
        "feedback_counts": feedback_counts,
    }


@router.post(
    "/{contract_id}/questions/{run_id}/feedback",
    response_model=QAFeedbackResponse,
)
def save_question_feedback(
    contract_id: ContractId,
    run_id: str,
    request: QAFeedbackRequest,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]
    if not metadata_store.contract_belongs_to_user(contract_id, user_id):
        raise HTTPException(status_code=404, detail="Contract not found")
    saved = qa_store.save_feedback(
        contract_id,
        run_id,
        user_id,
        request.vote,
        request.comment,
    )
    if saved is None:
        raise HTTPException(status_code=404, detail="Question run not found")
    return saved
