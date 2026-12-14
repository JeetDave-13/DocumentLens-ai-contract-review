"""Tool: find the text of one clause type in a contract.

Why a tool and not a plain function? The review workflow calls it once per clause
type, and a tool has a name, a description and a checked input schema, so it can
also be given to an LLM that chooses tools by itself.
"""
from langchain_core.tools import tool
from pydantic import BaseModel, Field, field_validator

from app.rag.evidence import find_evidence
from app.schemas.clauses import CLAUSE_DEFINITIONS
from app.schemas.contract import CONTRACT_ID_PATTERN
from app.storage.metadata_store import metadata_store


class ClauseLookupInput(BaseModel):
    contract_id: str = Field(pattern=CONTRACT_ID_PATTERN, description="32-character contract id")
    clause_type: str = Field(description="One of: " + ", ".join(CLAUSE_DEFINITIONS))
    top_k: int = Field(default=3, ge=1, le=10, description="How many chunks to return")

    @field_validator("clause_type")
    @classmethod
    def clause_type_must_be_known(cls, value: str) -> str:
        if value not in CLAUSE_DEFINITIONS:
            raise ValueError("Unknown clause type")
        return value


@tool("clause_lookup_tool", args_schema=ClauseLookupInput)
def clause_lookup_tool(contract_id: str, clause_type: str, top_k: int = 3) -> dict:
    """Search a contract for the chunks that most likely contain a given clause type."""
    if not metadata_store.exists(contract_id):
        return {"error": "Contract not found"}

    # We keep the top chunks even when their score is low. The query is a list of keywords (not a
    # real question), so reranker scores are less reliable here. The review workflow decides
    # "found / not found" later, and every extracted clause must be quoted word for word.
    query = CLAUSE_DEFINITIONS[clause_type]
    chunks = find_evidence(query, contract_id, top_k=top_k)
    return {"contract_id": contract_id, "clause_type": clause_type, "chunks": chunks}
