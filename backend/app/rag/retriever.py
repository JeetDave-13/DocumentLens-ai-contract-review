"""Retrieval: vector search, BM25 search, or both merged with Reciprocal Rank Fusion."""
from app.core.config import settings
from app.rag import embeddings
from app.rag.bm25_retriever import search_bm25
from app.rag.vector_store import search_vectors
from app.storage.metadata_store import metadata_store

MODES = ("vector", "bm25", "hybrid")


def reciprocal_rank_fusion(rank_lists: list[list[str]], k: int = 60) -> dict[str, float]:
    """Merge several ranked lists of chunk ids.

    A chunk at rank r (1 = best) in a list earns 1 / (k + r). Scores are added up
    over all lists, so a chunk that ranks well in BOTH searches wins.
    """
    scores: dict[str, float] = {}
    for ranked_ids in rank_lists:
        for position, chunk_id in enumerate(ranked_ids):
            rank = position + 1
            scores[chunk_id] = scores.get(chunk_id, 0.0) + 1.0 / (k + rank)
    return scores


def retrieve(question: str, contract_id: str, top_k: int, mode: str = "hybrid") -> list[dict]:
    """Return up to top_k chunks (with metadata and scores) from ONE contract."""
    if mode not in MODES:
        raise ValueError(f"mode must be one of {MODES}")
    if top_k < 1:
        raise ValueError("top_k must be at least 1")

    n_candidates = max(top_k, settings.retrieval_candidates)
    vector_scores: dict[str, float] = {}
    bm25_scores: dict[str, float] = {}
    vector_ids: list[str] = []
    bm25_ids: list[str] = []

    if mode in ("vector", "hybrid"):
        query_embedding = embeddings.embed_query(question)
        for chunk_id, score in search_vectors(query_embedding, contract_id, n_candidates):
            vector_ids.append(chunk_id)
            vector_scores[chunk_id] = score

    if mode in ("bm25", "hybrid"):
        for chunk_id, score in search_bm25(question, contract_id, n_candidates):
            bm25_ids.append(chunk_id)
            bm25_scores[chunk_id] = score

    # Decide the final order
    if mode == "vector":
        ordered_ids = vector_ids
        fused: dict[str, float] = {}
    elif mode == "bm25":
        ordered_ids = bm25_ids
        fused = {}
    else:
        fused = reciprocal_rank_fusion([vector_ids, bm25_ids], k=settings.rrf_k)
        ordered_ids = sorted(fused, key=lambda chunk_id: fused[chunk_id], reverse=True)

    # Read the real text from the metadata store (single source of truth)
    chunk_map = {chunk["chunk_id"]: chunk for chunk in metadata_store.get_chunks(contract_id)}
    results = []
    for chunk_id in ordered_ids[:top_k]:
        chunk = chunk_map.get(chunk_id)
        if chunk is None:
            continue
        item = dict(chunk)
        item["vector_score"] = vector_scores.get(chunk_id)
        item["bm25_score"] = bm25_scores.get(chunk_id)
        item["rrf_score"] = fused.get(chunk_id)
        results.append(item)
    return results
