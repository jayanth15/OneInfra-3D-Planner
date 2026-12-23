from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time

from fastapi import Depends, HTTPException, Request, Response, status

from .config import settings
from .schemas import AuthStatusResponse


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * ((4 - len(encoded) % 4) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def _sign(payload_b64: str) -> str:
    digest = hmac.new(
        settings.session_secret.encode("utf-8"),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return _b64url_encode(digest)


def create_session_token(email: str) -> str:
    payload = {
        "sub": email,
        "role": "admin",
        "exp": int(time.time()) + settings.session_ttl_seconds,
    }
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signature = _sign(payload_b64)
    return f"{payload_b64}.{signature}"


def verify_session_token(token: str | None) -> dict | None:
    if not token or "." not in token:
        return None
    parts = token.split(".", 1)
    if len(parts) != 2:
        return None
    payload_b64, sig = parts
    expected_sig = _sign(payload_b64)
    if not hmac.compare_digest(sig, expected_sig):
        return None
    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception:
        return None
    if not isinstance(payload, dict):
        return None
    if int(payload.get("exp", 0)) < int(time.time()):
        return None
    if payload.get("role") != "admin":
        return None
    return payload


def verify_admin_credentials(email: str, password: str) -> bool:
    email_ok = hmac.compare_digest(email.strip().lower(), settings.admin_email.strip().lower())
    pw_ok = hmac.compare_digest(password, settings.admin_password)
    return email_ok and pw_ok


def set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        max_age=settings.session_ttl_seconds,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=settings.session_cookie_name, path="/")


def get_current_admin_optional(request: Request) -> AuthStatusResponse:
    token = request.cookies.get(settings.session_cookie_name)
    payload = verify_session_token(token)
    if payload:
        return AuthStatusResponse(authenticated=True, email=str(payload["sub"]), role="admin")
    return AuthStatusResponse(authenticated=False, email=None, role="viewer")


def require_admin(auth: AuthStatusResponse = Depends(get_current_admin_optional)) -> AuthStatusResponse:
    if not auth.authenticated or auth.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Admin sign-in required to modify projects.",
        )
    return auth
