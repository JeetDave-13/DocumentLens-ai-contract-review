"""One function that finds evidence: hybrid retrieval -> reranking -> threshold check."""
import time

from app.core.config import settings
from app.rag import reranker
from app.rag.retriever import retrieve_with_trace


def find_evidence(question: str, contract_id: str, top_k: int | None = None) -> list[dict]:
    """Return the top_k best chunks. Each chunk has "passes_threshold": is it strong enough
    to count as evidence?"""
    ranked, _ = find_evidence_with_trace(question, contract_id, top_k)
    return ranked


def find_evidence_with_trace(
    question: str,
    contract_id: str,
    top_k: int | None = None,
) -> tuple[list[dict], dict]:
    final_k = top_k or settings.top_k_default
    candidates, trace = retrieve_with_trace(
        question,
        contract_id,
        top_k=settings.retrieval_candidates,
        mode="hybrid",
    )
    started = time.perf_counter()
    ranked = reranker.rerank(question, candidates, top_k=min(len(candidates), max(final_k, 5)))
    trace["timings_ms"]["rerank"] = round((time.perf_counter() - started) * 1000, 2)

    threshold = settings.evidence_threshold
    gate_chunks = ranked[:final_k]
    best_score = max((chunk["rerank_score"] for chunk in gate_chunks), default=0.0)
    trace["reranked_top5"] = [
        {
            "chunk_id": chunk["chunk_id"],
            "page_number": chunk["page_number"],
            "rerank_score": chunk["rerank_score"],
            "passes_threshold": chunk["rerank_score"] >= threshold,
            "text": chunk["text"][:500],
        }
        for chunk in ranked[:5]
    ]
    trace["evidence_gate"] = {
        "threshold": threshold,
        "best_score": best_score,
        "passed": any(chunk["rerank_score"] >= threshold for chunk in gate_chunks),
        "accepted_chunk_ids": [],
        "rejected_chunk_ids": [],
    }

    ranked = gate_chunks
    for chunk in ranked:
        chunk["passes_threshold"] = chunk["rerank_score"] >= threshold
    return ranked, trace
