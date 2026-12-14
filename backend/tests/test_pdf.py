import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.rag.loaders import PdfError
from app.services.pdf_service import PdfTooLargeError, read_pdf, validate_pdf_bytes
from tests.conftest import make_pdf_bytes

client = TestClient(app)


def test_read_pdf_extracts_text_per_page(sample_pdf):
    pages = read_pdf(sample_pdf)
    assert [page["page_number"] for page in pages] == [1, 2]
    assert "Governing Law" in pages[0]["text"]
    assert "Termination" in pages[1]["text"]


def test_rejects_non_pdf_bytes():
    with pytest.raises(PdfError):
        validate_pdf_bytes(b"this is just text, not a pdf" * 20)


def test_rejects_empty_file():
    with pytest.raises(PdfError):
        validate_pdf_bytes(b"")


def test_rejects_too_large_file(monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "max_upload_mb", 0)
    with pytest.raises(PdfTooLargeError):
        validate_pdf_bytes(b"%PDF-1.4 " + b"x" * 100)


def test_rejects_pdf_without_text():
    blank = make_pdf_bytes([""])
    with pytest.raises(PdfError):
        read_pdf(blank)


def test_rejects_too_many_pages(monkeypatch, sample_pdf):
    from app.core.config import settings
    monkeypatch.setattr(settings, "max_pdf_pages", 1)
    with pytest.raises(PdfError):
        read_pdf(sample_pdf)


def test_upload_get_delete_flow(sample_pdf):
    response = client.post("/contracts/upload", files={"file": ("../../evil.pdf", sample_pdf, "application/pdf")})
    assert response.status_code == 201
    info = response.json()
    assert info["num_pages"] == 2
    assert info["filename"] == "evil.pdf"  # the folder part of the name is removed
    contract_id = info["contract_id"]
    listed = client.get("/contracts").json()
    assert any(item["contract_id"] == contract_id for item in listed)

    detail = client.get(f"/contracts/{contract_id}")
    assert detail.status_code == 200
    chunks = detail.json()["chunks"]
    assert len(chunks) == info["num_chunks"]
    assert chunks[0]["text"] is None  # text is hidden unless include_text=true

    with_text = client.get(f"/contracts/{contract_id}", params={"include_text": True}).json()
    assert with_text["chunks"][0]["text"]

    assert client.delete(f"/contracts/{contract_id}").status_code == 200
    assert client.get(f"/contracts/{contract_id}").status_code == 404
    assert all(item["contract_id"] != contract_id for item in client.get("/contracts").json())


def test_upload_rejects_fake_pdf():
    response = client.post("/contracts/upload", files={"file": ("a.pdf", b"not a pdf at all", "application/pdf")})
    assert response.status_code == 400


def test_bad_contract_id_is_rejected():
    assert client.get("/contracts/not-a-valid-id").status_code == 422
    assert client.get("/contracts/..%2F..%2Fetc").status_code in (404, 422)


def test_health_works():
    assert client.get("/health").json() == {"status": "ok"}


def test_current_user_endpoint_works_when_auth_is_disabled():
    response = client.get("/auth/me")
    assert response.status_code == 200
    assert response.json()["username"] == "local-dev"


def test_api_key_is_required_when_auth_is_on(monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "auth_disabled", False)
    monkeypatch.setattr(settings, "api_key", "a-very-long-secret-key-123")
    assert client.get("/contracts/" + "a" * 32).status_code == 401
    wrong = client.get("/contracts/" + "a" * 32, headers={"X-API-Key": "wrong"})
    assert wrong.status_code == 401
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"X-API-Key": "wrong"}).status_code == 401
    session = client.get(
        "/auth/me",
        headers={"X-API-Key": "a-very-long-secret-key-123"},
    )
    assert session.json()["username"] == "legacy-api-key"
    right = client.get("/contracts/" + "a" * 32, headers={"X-API-Key": "a-very-long-secret-key-123"})
    assert right.status_code == 404  # authorised, but the contract does not exist
    assert client.get("/health").status_code == 200  # health needs no key


def test_upload_txt_contract_flow():
    txt_bytes = ("Governing Law: This Agreement is governed by the laws of California. " * 10).encode("utf-8")
    response = client.post("/contracts/upload", files={"file": ("nda.txt", txt_bytes, "text/plain")})
    assert response.status_code == 201
    info = response.json()
    assert info["filename"] == "nda.txt"
    assert info["num_pages"] == 1
    assert client.delete(f"/contracts/{info['contract_id']}").status_code == 200


def test_upload_rejects_binary_disguised_as_txt():
    response = client.post("/contracts/upload", files={"file": ("bad.txt", b"\x00\xff\xfe" * 100, "text/plain")})
    assert response.status_code == 400
