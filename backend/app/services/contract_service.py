"""Create, read and delete contracts. Ties together PDF reading, chunking, embeddings and storage."""
import logging
import os
import re
import uuid
from datetime import datetime, timezone

from app.rag import embeddings
from app.rag.bm25_retriever import drop_index
from app.rag.chunking import split_pages_into_chunks
from app.rag.vector_store import add_chunks, delete_contract_vectors
from app.services.pdf_service import read_contract_file, read_pdf
from app.storage.metadata_store import metadata_store

logger = logging.getLogger("doclens.contracts")


def clean_filename(filename: str | None) -> str:
    """The file name is only for display. We never use it as a path on disk."""
    name = os.path.basename((filename or "contract.pdf").replace("\\", "/"))
    name = re.sub(r"[^A-Za-z0-9._ -]", "_", name)
    return name[:100] or "contract.pdf"


def ingest_pages(
    pages: list[dict],
    filename: str,
    raw_bytes: bytes | None = None,
    raw_ext: str = ".pdf",
    user_id: str | None = None,
) -> dict:
    """Chunk, embed and store pages. Returns the contract info dict.

    If any step fails, everything stored so far is removed again.
    """
    contract_id = uuid.uuid4().hex
    try:
        chunks = split_pages_into_chunks(contract_id, pages)
        if not chunks:
            raise ValueError("No text chunks could be created")

        vectors = embeddings.embed_texts([chunk["text"] for chunk in chunks])
        add_chunks(chunks, vectors)

        info = {
            "contract_id": contract_id,
            "filename": clean_filename(filename),
            "num_pages": len(pages),
            "num_chunks": len(chunks),
            "num_characters": sum(len(page["text"]) for page in pages),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        if raw_bytes is not None:
            ext = raw_ext if raw_ext in (".pdf", ".txt") else ".pdf"
            metadata_store.save_source_file(contract_id, raw_bytes, ext)
        metadata_store.save_contract(info, pages, chunks, user_id=user_id)
        return info
    except Exception as error:
        logger.error("Ingestion failed (%s). Cleaning up.", type(error).__name__)
        remove_contract(contract_id)
        raise


def create_contract_from_pdf(
    data: bytes,
    filename: str | None,
    user_id: str | None = None,
) -> dict:
    pages = read_pdf(data)  # raises PdfError if the file is not acceptable
    return ingest_pages(pages, filename or "contract.pdf", raw_bytes=data, raw_ext=".pdf", user_id=user_id)


def create_contract_from_file(
    data: bytes,
    filename: str | None,
    user_id: str | None = None,
) -> dict:
    pages, ext = read_contract_file(data, filename)
    default_name = "contract.txt" if ext == ".txt" else "contract.pdf"
    return ingest_pages(pages, filename or default_name, raw_bytes=data, raw_ext=ext, user_id=user_id)


def get_contract_detail(
    contract_id: str,
    include_text: bool = False,
    user_id: str | None = None,
) -> dict | None:
    info = (
        metadata_store.get_contract_for_user(contract_id, user_id)
        if user_id is not None
        else metadata_store.get_contract(contract_id)
    )
    if info is None:
        return None
    chunks = []
    for chunk in metadata_store.get_chunks(contract_id, user_id):
        item = {
            "chunk_id": chunk["chunk_id"],
            "contract_id": chunk["contract_id"],
            "page_number": chunk["page_number"],
            "chunk_index": chunk["chunk_index"],
            "start_index": chunk["start_index"],
            "char_count": len(chunk["text"]),
            "text": chunk["text"] if include_text else None,
        }
        chunks.append(item)
    return {**info, "chunks": chunks}


def list_contracts(user_id: str | None = None) -> list[dict]:
    return metadata_store.list_contracts(user_id)


def remove_contract(contract_id: str, user_id: str | None = None) -> bool:
    """Delete the contract from every place it is stored."""
    info = (
        metadata_store.get_contract_for_user(contract_id, user_id)
        if user_id is not None
        else metadata_store.get_contract(contract_id)
    )
    if user_id is not None and info is None:
        return False
    existed = info is not None
    try:
        delete_contract_vectors(contract_id)
    except Exception as error:
        logger.error("Could not delete vectors (%s)", type(error).__name__)
    drop_index(contract_id)
    metadata_store.delete_source_file(contract_id)
    removed_metadata = metadata_store.delete_contract(contract_id, user_id)
    return existed or removed_metadata
