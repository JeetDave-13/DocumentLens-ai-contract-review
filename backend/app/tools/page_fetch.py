"""Tool: fetch the text and metadata of one page."""
from langchain_core.tools import tool
from pydantic import BaseModel, Field

from app.schemas.contract import CONTRACT_ID_PATTERN
from app.storage.metadata_store import metadata_store


class PageFetchInput(BaseModel):
    contract_id: str = Field(pattern=CONTRACT_ID_PATTERN, description="32-character contract id")
    page_number: int = Field(ge=1, le=10000, description="Page number, starting at 1")


@tool("page_fetch_tool", args_schema=PageFetchInput)
def page_fetch_tool(contract_id: str, page_number: int) -> dict:
    """Get the full text of one page of a contract, and the chunks that belong to it."""
    info = metadata_store.get_contract(contract_id)
    if info is None:
        return {"error": "Contract not found"}
    if page_number > info["num_pages"]:
        return {"error": f"Page {page_number} does not exist (the contract has {info['num_pages']} pages)"}

    page = metadata_store.get_page(contract_id, page_number)
    if page is None:
        return {"error": f"Page {page_number} has no readable text"}

    chunks = [c for c in metadata_store.get_chunks(contract_id) if c["page_number"] == page_number]
    return {
        "contract_id": contract_id,
        "page_number": page_number,
        "num_pages": info["num_pages"],
        "text": page["text"],
        "chunks": chunks,
    }
