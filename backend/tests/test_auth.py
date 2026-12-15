"""Authentication and contract-ownership API tests."""
from datetime import datetime, timedelta, timezone
import uuid

import jwt
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app

client = TestClient(app)
TEST_JWT_SECRET = "test-jwt-secret-key-with-at-least-32-characters"


@pytest.fixture(autouse=True)
def require_jwt_auth(monkeypatch):
    monkeypatch.setattr(settings, "auth_disabled", False)
    monkeypatch.setattr(settings, "api_key", "")
    monkeypatch.setattr(settings, "jwt_secret_key", TEST_JWT_SECRET)


def create_account(username: str | None = None) -> dict:
    response = client.post(
        "/auth/signup",
        json={"username": username or f"user-{uuid.uuid4().hex[:12]}", "password": "correct horse"},
    )
    assert response.status_code == 201
    return response.json()


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_signup_and_get_current_user():
    account = create_account()

    response = client.get("/auth/me", headers=auth_headers(account["access_token"]))

    assert response.status_code == 200
    assert response.json()["id"] == account["user"]["id"]
    assert response.json()["username"] == account["user"]["username"]
    assert "password_hash" not in response.json()


def test_signup_validates_username_and_password_lengths():
    short_username = client.post(
        "/auth/signup",
        json={"username": "ab", "password": "correct horse"},
    )
    blank_username = client.post(
        "/auth/signup",
        json={"username": "   ", "password": "correct horse"},
    )
    short_password = client.post(
        "/auth/signup",
        json={"username": "valid-user", "password": "12345"},
    )

    assert short_username.status_code == 422
    assert blank_username.status_code == 422
    assert short_password.status_code == 422


def test_duplicate_usernames_are_rejected_case_insensitively():
    username = f"Owner-{uuid.uuid4().hex[:10]}"
    create_account(username)

    duplicate = client.post(
        "/auth/signup",
        json={"username": username.swapcase(), "password": "another password"},
    )

    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "Username already exists"


def test_login_success_and_invalid_password():
    account = create_account()

    success = client.post(
        "/auth/login",
        json={"username": account["user"]["username"].upper(), "password": "correct horse"},
    )
    failure = client.post(
        "/auth/login",
        json={"username": account["user"]["username"], "password": "wrong password"},
    )

    assert success.status_code == 200
    assert success.json()["user"]["id"] == account["user"]["id"]
    assert failure.status_code == 401
    assert failure.json()["detail"] == "Invalid username or password"


def test_invalid_and_expired_jwts_are_rejected():
    account = create_account()
    invalid = client.get("/auth/me", headers=auth_headers("not.a.jwt"))
    expired_token = jwt.encode(
        {
            "sub": account["user"]["id"],
            "exp": datetime.now(timezone.utc) - timedelta(minutes=1),
        },
        TEST_JWT_SECRET,
        algorithm="HS256",
    )
    expired = client.get("/auth/me", headers=auth_headers(expired_token))

    assert invalid.status_code == 401
    assert expired.status_code == 401


def test_contracts_and_analysis_are_isolated_by_owner(sample_pdf):
    owner = create_account()
    other_user = create_account()
    upload = client.post(
        "/contracts/upload",
        headers=auth_headers(owner["access_token"]),
        files={"file": ("owned.pdf", sample_pdf, "application/pdf")},
    )
    assert upload.status_code == 201
    contract_id = upload.json()["contract_id"]
    owner_headers = auth_headers(owner["access_token"])
    other_headers = auth_headers(other_user["access_token"])

    assert client.get("/contracts", headers=owner_headers).json()[0]["contract_id"] == contract_id
    assert client.get("/contracts", headers=other_headers).json() == []
    assert client.get(f"/contracts/{contract_id}", headers=other_headers).status_code == 404
    assert client.delete(f"/contracts/{contract_id}", headers=other_headers).status_code == 404
    assert client.post(
        f"/contracts/{contract_id}/ask",
        headers=other_headers,
        json={"question": "What does this agreement say?"},
    ).status_code == 404
    assert client.get(f"/contracts/{contract_id}/questions", headers=other_headers).status_code == 404
    assert client.post(f"/contracts/{contract_id}/review", headers=other_headers).status_code == 404
    assert client.get(f"/contracts/{contract_id}/review", headers=other_headers).status_code == 404

    assert client.get(f"/contracts/{contract_id}", headers=owner_headers).status_code == 200
    assert client.delete(f"/contracts/{contract_id}", headers=owner_headers).status_code == 200
