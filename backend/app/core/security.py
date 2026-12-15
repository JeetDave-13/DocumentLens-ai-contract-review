"""JWT authentication with optional legacy API-key support."""
import hmac

import jwt
from fastapi import Depends, Header, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import settings
from app.storage.database import database

bearer_scheme = HTTPBearer(auto_error=False)


def _unauthorized(detail: str = "Authentication required") -> HTTPException:
    return HTTPException(
        status_code=401,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    x_api_key: str | None = Header(default=None),
) -> dict:
    if settings.auth_disabled:
        return database.get_or_create_system_user("local-dev")

    if credentials is not None:
        try:
            claims = jwt.decode(
                credentials.credentials,
                settings.jwt_secret_key,
                algorithms=["HS256"],
            )
        except jwt.PyJWTError as error:
            raise _unauthorized("Invalid or expired access token") from error

        user_id = claims.get("sub")
        if not isinstance(user_id, str):
            raise _unauthorized("Invalid access token")
        user = database.get_user_by_id(user_id)
        if user is None:
            raise _unauthorized("Invalid access token")
        return user

    if settings.api_key and x_api_key:
        given = x_api_key.encode("utf-8")
        expected = settings.api_key.encode("utf-8")
        if hmac.compare_digest(given, expected):
            return database.get_or_create_system_user("legacy-api-key")

    raise _unauthorized()
