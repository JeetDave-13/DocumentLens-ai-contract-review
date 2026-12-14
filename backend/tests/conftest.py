"""Shared test setup. Tests never call real LLMs or download models: we use small fakes."""
import hashlib
import math
import os
import tempfile

# These must be set BEFORE the app is imported, so tests never touch real data or real keys
_temp_folder = tempfile.mkdtemp(prefix="doclens_test_")
os.environ["DATA_DIR"] = os.path.join(_temp_folder, "data")
os.environ["CHROMA_DIR"] = os.path.join(_temp_folder, "chroma")
os.environ["DOCLENS_AUTH_DISABLED"] = "true"
os.environ["JWT_SECRET_KEY"] = "test-only-jwt-secret-key-at-least-32-characters"
os.environ["DOCLENS_API_KEY"] = ""
os.environ["GEMINI_API_KEY"] = ""
os.environ["GROQ_API_KEY"] = ""
os.environ["LLM_FALLBACK_PROVIDER"] = ""

import pymupdf  # noqa: E402
import pytest  # noqa: E402

from app.rag import embeddings, reranker  # noqa: E402
from app.rag.bm25_retriever import tokenize  # noqa: E402
from app.services import contract_service  # noqa: E402

PAGE_ONE = """MUTUAL NON-DISCLOSURE AGREEMENT

1. Confidentiality. Each party shall keep the other party's Confidential Information secret and shall not disclose it to any third party. This obligation continues for five (5) years after termination.

2. Governing Law. This Agreement is governed by the laws of the State of Delaware, USA. Any dispute shall be heard in the courts of Wilmington, Delaware.
"""

PAGE_TWO = """3. Termination. Either party may terminate this Agreement for convenience by giving thirty (30) days written notice to the other party.

4. Limitation of Liability. The total liability of either party under this Agreement shall not exceed USD 50,000.

5. Payment. All fees are due within thirty (30) days of the invoice date. Fees are non-refundable.
"""


def fake_embed_texts(texts):
    """A tiny stand-in for the real model: hashes words into a 128-number vector."""
    vectors = []
    for text in texts:
        vector = [0.0] * 128
        for word in tokenize(text):
            slot = int(hashlib.md5(word.encode()).hexdigest(), 16) % 128
            vector[slot] += 1.0
        length = math.sqrt(sum(value * value for value in vector)) or 1.0
        vectors.append([value / length for value in vector])
    return vectors


def fake_rerank(question, chunks, top_k):
    """Score = share of question words found in the chunk (between 0 and 1)."""
    question_words = set(tokenize(question))
    reranked = []
    for chunk in chunks:
        chunk_words = set(tokenize(chunk["text"]))
        overlap = len(question_words & chunk_words) / max(len(question_words), 1)
        item = dict(chunk)
        item["rerank_score"] = overlap
        reranked.append(item)
    reranked.sort(key=lambda item: item["rerank_score"], reverse=True)
    return reranked[:top_k]


@pytest.fixture(autouse=True)
def fake_models(monkeypatch):
    monkeypatch.setattr(embeddings, "embed_texts", fake_embed_texts)
    monkeypatch.setattr(reranker, "rerank", fake_rerank)


def make_pdf_bytes(page_texts: list[str]) -> bytes:
    document = pymupdf.open()
    for text in page_texts:
        page = document.new_page()
        page.insert_textbox(pymupdf.Rect(50, 50, 545, 790), text, fontsize=10)
    data = document.tobytes()
    document.close()
    return data


@pytest.fixture
def sample_pdf() -> bytes:
    return make_pdf_bytes([PAGE_ONE, PAGE_TWO])


@pytest.fixture
def contract_id(sample_pdf) -> str:
    info = contract_service.create_contract_from_pdf(sample_pdf, "sample.pdf")
    yield info["contract_id"]
    contract_service.remove_contract(info["contract_id"])
