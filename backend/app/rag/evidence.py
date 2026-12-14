"""One function that finds evidence: hybrid retrieval -> reranking -> threshold check."""
from app.core.config import settings
from app.rag import reranker
from app.rag.retriever import retrieve


def find_evidence(question: str, contract_id: str, top_k: int | None = None) -> list[dict]:
    """Return the top_k best chunks. Each chunk has "passes_threshold": is it strong enough
    to count as evidence?"""
    final_k = top_k or settings.top_k_default
    candidates = retrieve(question, contract_id, top_k=settings.retrieval_candidates, mode="hybrid")
    ranked = reranker.rerank(question, candidates, top_k=final_k)
    for chunk in ranked:
        chunk["passes_threshold"] = chunk["rerank_score"] >= settings.evidence_threshold
    return ranked
