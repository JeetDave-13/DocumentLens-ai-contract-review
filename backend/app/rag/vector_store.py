"""Persistent vector storage with ChromaDB. Text itself lives in the metadata store."""
import threading

import chromadb
from chromadb.config import Settings as ChromaSettings

from app.core.config import settings

COLLECTION_NAME = "contract_chunks"
_client = None
_lock = threading.Lock()


def get_collection():
    global _client
    with _lock:
        if _client is None:
            settings.chroma_dir.mkdir(parents=True, exist_ok=True)
            _client = chromadb.PersistentClient(
                path=str(settings.chroma_dir),
                settings=ChromaSettings(anonymized_telemetry=False),  # no usage data sent out
            )
    return _client.get_or_create_collection(name=COLLECTION_NAME, metadata={"hnsw:space": "cosine"})


def add_chunks(chunks: list[dict], embeddings: list[list[float]]) -> None:
    collection = get_collection()
    batch_size = 200
    for start in range(0, len(chunks), batch_size):
        batch = chunks[start : start + batch_size]
        collection.add(
            ids=[chunk["chunk_id"] for chunk in batch],
            embeddings=embeddings[start : start + batch_size],
            metadatas=[
                {
                    "contract_id": chunk["contract_id"],
                    "page_number": chunk["page_number"],
                    "chunk_index": chunk["chunk_index"],
                    "start_index": chunk["start_index"],
                }
                for chunk in batch
            ],
        )


def search_vectors(query_embedding: list[float], contract_id: str, n_results: int) -> list[tuple[str, float]]:
    """Return [(chunk_id, similarity)] for ONE contract. Similarity is 1 - cosine distance."""
    collection = get_collection()
    # The "where" filter keeps other contracts out of the results
    stored = collection.get(where={"contract_id": contract_id}, include=[])
    available = len(stored["ids"])
    if available == 0:
        return []

    result = collection.query(
        query_embeddings=[query_embedding],
        n_results=min(n_results, available),
        where={"contract_id": contract_id},
        include=["distances"],
    )
    ids = result["ids"][0]
    distances = result["distances"][0]
    return [(chunk_id, 1.0 - distance) for chunk_id, distance in zip(ids, distances)]


def delete_contract_vectors(contract_id: str) -> None:
    get_collection().delete(where={"contract_id": contract_id})
