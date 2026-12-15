import pytest

from app.core.config import settings
from app.llm import adapter


class FlakyClient:
    def __init__(self, failures, error_text):
        self.failures = failures
        self.error_text = error_text
        self.calls = 0

    def invoke(self, messages):
        self.calls += 1
        if self.calls <= self.failures:
            raise RuntimeError(self.error_text)

        class Reply:
            content = "ok"
        return Reply()


@pytest.fixture(autouse=True)
def no_sleep(monkeypatch):
    monkeypatch.setattr(adapter.time, "sleep", lambda seconds: None)
    monkeypatch.setattr(adapter, "_clients", {})


def test_rate_limit_is_retried(monkeypatch):
    client = FlakyClient(failures=2, error_text="429 RESOURCE_EXHAUSTED quota")
    monkeypatch.setattr(adapter, "build_client", lambda provider: client)
    assert adapter.ask_text(["hi"]) == "ok"
    assert client.calls == 3


def test_gateway_timeout_is_retried(monkeypatch):
    client = FlakyClient(failures=1, error_text="504 Gateway Timeout")
    monkeypatch.setattr(adapter, "build_client", lambda provider: client)
    assert adapter.ask_text(["hi"]) == "ok"
    assert client.calls == 2


def test_permanent_error_is_not_retried_and_hides_details(monkeypatch):
    client = FlakyClient(failures=5, error_text="invalid key AIzaSySECRET123")
    monkeypatch.setattr(adapter, "build_client", lambda provider: client)
    with pytest.raises(adapter.LLMError) as caught:
        adapter.ask_text(["hi"])
    assert client.calls == 1
    assert "SECRET" not in str(caught.value)


def test_fallback_provider_is_used(monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "gemini")
    monkeypatch.setattr(settings, "llm_fallback_provider", "groq")
    good = FlakyClient(failures=0, error_text="")
    bad = FlakyClient(failures=99, error_text="invalid key")
    monkeypatch.setattr(adapter, "build_client", lambda provider: bad if provider == "gemini" else good)
    assert adapter.ask_text(["hi"]) == "ok"
    assert bad.calls == 1 and good.calls == 1


def test_missing_key_gives_clear_error():
    with pytest.raises(adapter.LLMError):
        adapter.build_client("gemini")  # tests run with empty keys


def test_token_usage_tracking(monkeypatch):
    class UsageClient:
        def invoke(self, messages):
            class Reply:
                content = "ok"
                usage_metadata = {"input_tokens": 12, "output_tokens": 8, "total_tokens": 20}
            return Reply()

    monkeypatch.setattr(adapter, "build_client", lambda provider: UsageClient())
    adapter.start_usage_tracking()
    assert adapter.ask_text(["hi"]) == "ok"
    usage = adapter.get_usage_tracking()
    assert usage["input_tokens"] == 12
    assert usage["output_tokens"] == 8
    assert usage["total_tokens"] == 20
    assert usage["llm_calls"] == 1
