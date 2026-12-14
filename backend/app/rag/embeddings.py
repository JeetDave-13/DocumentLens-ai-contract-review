"""Local embeddings with Sentence Transformers (no API key, no data leaves your machine)."""
import threading

from app.core.config import settings

_model = None
_lock = threading.Lock()


def get_embedding_model():
    global _model
    with _lock:
        if _model is None:
            # Imported here so the app starts fast and tests can run without the model
            from sentence_transformers import SentenceTransformer

            _model = SentenceTransformer(settings.embedding_model)
    return _model


def embed_texts(texts: list[str]) -> list[list[float]]:
    if not texts:
        return []
    model = get_embedding_model()
    vectors = model.encode(texts, normalize_embeddings=True, batch_size=32, show_progress_bar=False)
    return vectors.tolist()


def embed_query(question: str) -> list[float]:
    return embed_texts([question])[0]
