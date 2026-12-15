"""Sign up, sign in, and inspect the current account."""
import sqlite3
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from passlib.context import CryptContext

from app.core.config import settings
from app.core.security import get_current_user
from app.schemas.auth import LoginRequest, SignUpRequest, TokenResponse, UserResponse
from app.storage.database import database

router = APIRouter(prefix="/auth", tags=["authentication"])
password_context = CryptContext(schemes=["bcrypt_sha256"], deprecated="auto")


def _token_response(user: dict) -> dict:
    expires_in = settings.jwt_expire_minutes * 60
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    access_token = jwt.encode(
        {"sub": user["id"], "exp": expires_at},
        settings.jwt_secret_key,
        algorithm="HS256",
    )
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "expires_in": expires_in,
        "user": {
            "id": user["id"],
            "username": user["username"],
            "created_at": user["created_at"],
        },
    }


@router.post("/signup", response_model=TokenResponse, status_code=201)
def sign_up(request: SignUpRequest):
    username = database.normalize_username(request.username)
    if len(username) < 3:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Username must be at least 3 characters",
        )

    password_hash = password_context.hash(request.password)
    try:
        user = database.create_user(username, password_hash)
    except sqlite3.IntegrityError as error:
        raise HTTPException(status_code=409, detail="Username already exists") from error
    return _token_response(user)


@router.post("/login", response_model=TokenResponse)
def sign_in(request: LoginRequest):
    user = database.get_user_by_username(request.username)
    if user is None or user["password_hash"].startswith("!") or not password_context.verify(
        request.password,
        user["password_hash"],
    ):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    return _token_response(user)


@router.get("/me", response_model=UserResponse)
def get_me(current_user: dict = Depends(get_current_user)):
    return current_user
