"""Tool: return the saved review report of a contract."""
from langchain_core.tools import tool
from pydantic import BaseModel, Field

from app.schemas.contract import CONTRACT_ID_PATTERN
from app.storage.metadata_store import metadata_store


class ContractSummaryInput(BaseModel):
    contract_id: str = Field(pattern=CONTRACT_ID_PATTERN, description="32-character contract id")


@tool("contract_summary_tool", args_schema=ContractSummaryInput)
def contract_summary_tool(contract_id: str) -> dict:
    """Get the structured review report (clauses and risk flags) for a contract."""
    if not metadata_store.exists(contract_id):
        return {"error": "Contract not found"}
    report = metadata_store.get_review(contract_id)
    if report is None:
        return {"error": "No review has been run for this contract yet"}
    return {"contract_id": contract_id, "report": report}
