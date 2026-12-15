"""Endpoints: ask a question about a contract, and read Q&A history."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException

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

    if state.get("status") == "error":
        code = state.get("error_code")
        if code == "invalid_input":
            raise HTTPException(status_code=400, detail=state.get("error", "Invalid input"))
        if code == "llm_unavailable":
            raise HTTPException(status_code=503, detail="The language model is temporarily unavailable. Try again later.")
        raise HTTPException(status_code=500, detail="The question could not be processed")

    response_data = {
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
    created_at = datetime.now(timezone.utc).isoformat()
    run_id = qa_store.save_run(contract_id, user_id, {**response_data, "created_at": created_at})
    response_data["run_id"] = run_id
    metadata_store.save_qa_record(
        contract_id,
        {
            "question": response_data["question"],
            "status": response_data["status"],
            "answer": response_data["answer"],
            "citations": response_data["citations"],
            "grounded": response_data["grounded"],
            "attempts": response_data["attempts"],
            "reason": response_data["reason"],
            "token_usage": response_data["token_usage"],
            "retrieval_trace": response_data["retrieval_trace"],
            "closest_clauses": response_data["closest_clauses"],
            "run_timeline": response_data["run_timeline"],
            "run_id": run_id,
            "created_at": created_at,
        },
        user_id,
    )
    return response_data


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
