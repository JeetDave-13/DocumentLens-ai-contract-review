"""Endpoints: run a contract review, and read the saved review."""
from fastapi import APIRouter, Depends, HTTPException

from app.core.security import get_current_user
from app.graphs.review_graph import run_review
from app.schemas.clauses import ReviewReport
from app.schemas.contract import ContractId
from app.storage.metadata_store import metadata_store

router = APIRouter(prefix="/contracts", tags=["review"])


@router.post("/{contract_id}/review", response_model=ReviewReport)
def create_review(
    contract_id: ContractId,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]
    if not metadata_store.contract_belongs_to_user(contract_id, user_id):
        raise HTTPException(status_code=404, detail="Contract not found")

    state = run_review(contract_id)
    if state.get("status") != "done":
        raise HTTPException(status_code=500, detail="The review could not be completed")

    metadata_store.save_review(contract_id, state["report"], user_id)
    return state["report"]


@router.get("/{contract_id}/review", response_model=ReviewReport)
def get_review(
    contract_id: ContractId,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]
    if not metadata_store.contract_belongs_to_user(contract_id, user_id):
        raise HTTPException(status_code=404, detail="Contract not found")
    report = metadata_store.get_review(contract_id, user_id)
    if report is None:
        raise HTTPException(status_code=404, detail="No review yet. Run POST /contracts/{id}/review first")
    return report
