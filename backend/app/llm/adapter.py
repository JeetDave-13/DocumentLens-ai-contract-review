"""One simple interface for Gemini and Groq.

The rest of the app only calls ask_text() or ask_structured(). Which provider is used
is decided by LLM_PROVIDER in .env.
"""
import contextvars
import logging
import threading
import time

from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_groq import ChatGroq
from pydantic import BaseModel

from app.core.config import settings

logger = logging.getLogger("doclens.llm")


class LLMError(Exception):
    """Raised when no provider could answer. The message is safe to show to users."""


_clients: dict[str, object] = {}

_usage_var: contextvars.ContextVar[dict | None] = contextvars.ContextVar("doclens_usage", default=None)
_usage_lock = threading.Lock()


def start_usage_tracking() -> dict:
    """Start a fresh token-usage counter for the current request or workflow."""
    tracker = {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0, "llm_calls": 0}
    _usage_var.set(tracker)
    return tracker


def get_usage_tracking() -> dict:
    tracker = _usage_var.get()
    if tracker is None:
        return {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0, "llm_calls": 0}
    with _usage_lock:
        return dict(tracker)


def _record_usage(reply) -> None:
    tracker = _usage_var.get()
    if tracker is None:
        return
    meta = getattr(reply, "usage_metadata", None) or {}
    in_tok = int(meta.get("input_tokens", 0) or 0)
    out_tok = int(meta.get("output_tokens", 0) or 0)
    tot_tok = int(meta.get("total_tokens", 0) or (in_tok + out_tok))
    with _usage_lock:
        tracker["input_tokens"] += in_tok
        tracker["output_tokens"] += out_tok
        tracker["total_tokens"] += tot_tok
        tracker["llm_calls"] += 1

_lock = threading.Lock()


def build_client(provider: str):
    """Create (or reuse) the LangChain chat model for a provider."""
    with _lock:
        if provider in _clients:
            return _clients[provider]

        if provider == "gemini":
            if not settings.gemini_api_key:
                raise LLMError("The Gemini API key is not configured")
            client = ChatGoogleGenerativeAI(
                model=settings.gemini_model,
                google_api_key=settings.gemini_api_key,
                temperature=0,  # 0 = most repeatable answers
                timeout=settings.llm_timeout,
                max_retries=1,  # we do our own retries below
            )
        elif provider == "groq":
            if not settings.groq_api_key:
                raise LLMError("The Groq API key is not configured")
            client = ChatGroq(
                model=settings.groq_model,
                api_key=settings.groq_api_key,
                temperature=0,
                timeout=settings.llm_timeout,
                max_retries=1,
            )
        else:
            raise LLMError("Unknown LLM provider")

        _clients[provider] = client
        return client


def providers_to_try() -> list[str]:
    providers = [settings.llm_provider]
    fallback = settings.llm_fallback_provider
    if fallback and fallback != settings.llm_provider:
        providers.append(fallback)
    return providers


def is_retryable(error: Exception) -> bool:
    """Rate limits and temporary server problems are worth retrying."""
    text = str(error).lower()
    signs = ["429", "rate limit", "rate_limit", "quota", "resource_exhausted",
             "503", "502", "504", "unavailable", "overloaded", "timeout", "timed out"]
    return any(sign in text for sign in signs)


def call_with_retry(provider: str, make_call):
    """Run make_call(). Retry with waiting times 1s, 2s, 4s ... if the error is temporary."""
    last_error = None
    for attempt in range(settings.llm_max_retries):
        try:
            return make_call()
        except LLMError:
            raise
        except Exception as error:
            last_error = error
            # Log only the provider and the error TYPE. Messages might contain keys or contract text.
            logger.warning("LLM call failed: provider=%s error=%s attempt=%d",
                           provider, type(error).__name__, attempt + 1)
            if not is_retryable(error):
                break
            time.sleep(2 ** attempt)
    raise LLMError(f"The {provider} request failed ({type(last_error).__name__})")


def run_with_fallback(make_call_for_client):
    """Try the main provider first, then the optional fallback provider."""
    failures = []
    for provider in providers_to_try():
        try:
            client = build_client(provider)
            return call_with_retry(provider, lambda: make_call_for_client(client))
        except LLMError as error:
            failures.append(str(error))
    raise LLMError("The language model is unavailable. " + " | ".join(failures))


def ask_text(messages: list) -> str:
    """Send messages, get plain text back."""
    def make_call(client):
        reply = client.invoke(messages)
        _record_usage(reply)
        content = reply.content
        if isinstance(content, list):  # some models return a list of parts
            content = "".join(part.get("text", "") if isinstance(part, dict) else str(part) for part in content)
        return str(content)

    return run_with_fallback(make_call)


def ask_structured(messages: list, schema: type[BaseModel]):
    """Send messages, get back an object of the given Pydantic class (already validated)."""
    def make_call(client):
        try:
            structured_client = client.with_structured_output(schema, include_raw=True)
            result = structured_client.invoke(messages)
            if isinstance(result, dict) and "parsed" in result:
                _record_usage(result.get("raw"))
                parsed = result["parsed"]
                if not isinstance(parsed, schema):
                    raise ValueError("The model did not return the requested structure")
                return parsed
        except TypeError:
            structured_client = client.with_structured_output(schema)
            result = structured_client.invoke(messages)
        if not isinstance(result, schema):
            raise ValueError("The model did not return the requested structure")
        _record_usage(None)
        return result

    return run_with_fallback(make_call)
