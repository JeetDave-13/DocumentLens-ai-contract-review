"""Cross-encoder reranking. It reads the question and a chunk TOGETHER, so it is more accurate
than the first-stage search, but slower. We only use it on a short candidate list."""
import math
import threading

from app.core.config import settings

_model = None
_lock = threading.Lock()


def get_reranker():
    global _model
    with _lock:
        if _model is None:
            from sentence_transformers import CrossEncoder

            _model = CrossEncoder(settings.reranker_model, max_length=512)
    return _model


def sigmoid(value: float) -> float:
    """Turn a raw model score into a number between 0 and 1."""
    if value >= 0:
        return 1.0 / (1.0 + math.exp(-value))
    exp_value = math.exp(value)
    return exp_value / (1.0 + exp_value)


def rerank(question: str, chunks: list[dict], top_k: int) -> list[dict]:
    """Return the best top_k chunks, each with a rerank_score between 0 and 1."""
    if not chunks:
        return []
    model = get_reranker()
    pairs = [(question, chunk["text"]) for chunk in chunks]
    raw_scores = model.predict(pairs, show_progress_bar=False)

    reranked = []
    for chunk, raw_score in zip(chunks, raw_scores):
        item = dict(chunk)
        item["rerank_score"] = sigmoid(float(raw_score))
        reranked.append(item)
    reranked.sort(key=lambda item: item["rerank_score"], reverse=True)
    return reranked[:top_k]
