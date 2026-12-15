"""All settings live here. Values come from environment variables / the .env file."""
import os
from pathlib import Path

from dotenv import load_dotenv

# backend/app/core/config.py -> project root is 3 folders up from "core"
PROJECT_ROOT = Path(__file__).resolve().parents[3]
load_dotenv(PROJECT_ROOT / ".env")


def get_text(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def get_int(name: str, default: int) -> int:
    value = os.getenv(name)
    if value is None or value.strip() == "":
        return default
    try:
        return int(value)
    except ValueError:
        raise ValueError(f"Environment variable {name} must be a whole number")


def get_float(name: str, default: float) -> float:
    value = os.getenv(name)
    if value is None or value.strip() == "":
        return default
    try:
        return float(value)
    except ValueError:
        raise ValueError(f"Environment variable {name} must be a number")


def get_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in ("1", "true", "yes")


class Settings:
    def __init__(self) -> None:
        # --- Authentication ---
        self.api_key = get_text("DOCLENS_API_KEY")
        self.auth_disabled = get_bool("DOCLENS_AUTH_DISABLED", False)
        self.jwt_secret_key = get_text("JWT_SECRET_KEY")
        self.jwt_expire_minutes = get_int("JWT_EXPIRE_MINUTES", 60)

        # --- LLM providers ---
        self.llm_provider = get_text("LLM_PROVIDER", "gemini").lower()
        self.llm_fallback_provider = get_text("LLM_FALLBACK_PROVIDER", "groq").lower()
        self.gemini_api_key = get_text("GEMINI_API_KEY")
        self.gemini_model = get_text("GEMINI_MODEL", "gemini-3.5-flash-lite")
        self.groq_api_key = get_text("GROQ_API_KEY")
        self.groq_model = get_text("GROQ_MODEL", "openai/gpt-oss-120b")
        self.llm_timeout = get_int("LLM_TIMEOUT_SECONDS", 60)
        self.llm_max_retries = get_int("LLM_MAX_RETRIES", 3)

        # --- Chunking ---
        self.chunk_size = get_int("CHUNK_SIZE", 1000)
        self.chunk_overlap = get_int("CHUNK_OVERLAP", 150)

        # --- Upload limits ---
        self.max_upload_mb = get_int("MAX_UPLOAD_MB", 10)
        self.max_pdf_pages = get_int("MAX_PDF_PAGES", 200)
        self.min_text_chars = get_int("MIN_TEXT_CHARS", 200)

        # --- Retrieval ---
        self.embedding_model = get_text("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2")
        self.reranker_model = get_text("RERANKER_MODEL", "cross-encoder/ms-marco-MiniLM-L-6-v2")
        self.retrieval_candidates = get_int("RETRIEVAL_CANDIDATES", 20)
        self.rrf_k = get_int("RRF_K", 60)
        self.top_k_default = get_int("TOP_K_DEFAULT", 3)
        self.top_k_deep = get_int("TOP_K_DEEP", 6)
        self.evidence_threshold = get_float("EVIDENCE_THRESHOLD", 0.30)

        # --- Workflows ---
        self.max_question_chars = get_int("MAX_QUESTION_CHARS", 500)
        self.max_answer_attempts = get_int("MAX_ANSWER_ATTEMPTS", 2)
        self.recursion_limit = get_int("RECURSION_LIMIT", 25)
        self.review_max_concurrency = get_int("REVIEW_MAX_CONCURRENCY", 3)
        self.max_evidence_chunks = get_int("MAX_EVIDENCE_CHUNKS", 8)

        # --- Storage ---
        self.data_dir = Path(get_text("DATA_DIR", str(PROJECT_ROOT / "data")))
        self.chroma_dir = Path(get_text("CHROMA_DIR", str(PROJECT_ROOT / "chroma_db")))
        self.raw_dir = self.data_dir / "raw"
        self.processed_dir = self.data_dir / "processed"

        self.log_level = get_text("LOG_LEVEL", "INFO").upper()

    def check(self) -> None:
        """Stop the app at startup if the configuration is unsafe or invalid."""
        if self.llm_provider not in ("gemini", "groq"):
            raise ValueError("LLM_PROVIDER must be 'gemini' or 'groq'")
        if self.llm_fallback_provider not in ("", "gemini", "groq"):
            raise ValueError("LLM_FALLBACK_PROVIDER must be empty, 'gemini' or 'groq'")
        if self.jwt_expire_minutes <= 0:
            raise ValueError("JWT_EXPIRE_MINUTES must be greater than zero")
        if len(self.jwt_secret_key) < 32:
            raise ValueError("Set JWT_SECRET_KEY to a random secret of at least 32 characters")
        if self.api_key and len(self.api_key) < 16:
            raise ValueError("DOCLENS_API_KEY must contain at least 16 characters when configured")
        if self.chunk_overlap >= self.chunk_size:
            raise ValueError("CHUNK_OVERLAP must be smaller than CHUNK_SIZE")

    def __repr__(self) -> str:
        # Never print the keys by accident
        return "Settings(<hidden>)"


settings = Settings()
