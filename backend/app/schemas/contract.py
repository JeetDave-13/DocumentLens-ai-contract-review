"""Request and response shapes for contract endpoints."""
from typing import Annotated

from fastapi import Path as PathParam
from pydantic import BaseModel

# Contract ids are random uuid4 hex strings. Checking this pattern everywhere
# stops path-traversal tricks such as "../../etc/passwd".
CONTRACT_ID_PATTERN = r"^[a-f0-9]{32}$"

# Use this type for the {contract_id} part of every URL
ContractId = Annotated[str, PathParam(pattern=CONTRACT_ID_PATTERN, description="32-character contract id")]


class ChunkInfo(BaseModel):
    chunk_id: str
    contract_id: str
    page_number: int
    chunk_index: int
    start_index: int
    char_count: int
    text: str | None = None  # only filled when include_text=true


class ContractInfo(BaseModel):
    contract_id: str
    filename: str
    num_pages: int
    num_chunks: int
    num_characters: int
    created_at: str


class ContractDetail(ContractInfo):
    chunks: list[ChunkInfo]


class DeleteResponse(BaseModel):
    contract_id: str
    deleted: bool
