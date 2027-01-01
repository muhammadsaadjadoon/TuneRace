"""Passwords, login cookies and the current user."""

from __future__ import annotations

import datetime as dt
import hashlib
import hmac
import secrets
import threading
import time
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from .config import SECURE_COOKIE, SESSION_DAYS
from .db import Login, User, get_db, now

COOKIE = "tunerace_session"
_N, _R, _P = 2**15, 8, 1
_MEM = 64 * 1024 * 1024
_tries: dict[str, list[float]] = {}
_lock = threading.Lock()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, maxmem=_MEM)
    return f"scrypt${salt.hex()}${key.hex()}"


_DUMMY = hash_password(secrets.token_hex(8))


def check_password(password: str, stored: str | None) -> bool:
    """Takes the same time for unknown accounts, so a caller cannot find out which emails exist."""
    _, salt, key = (stored or _DUMMY).split("$")
    test = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=_N, r=_R, p=_P, maxmem=_MEM)
    return hmac.compare_digest(test.hex(), key) and stored is not None


def slow_down(key: str, limit: int = 8, window: int = 300) -> None:
    """At most `limit` failed attempts per email in five minutes."""
    with _lock:
        recent = [t for t in _tries.get(key, []) if time.monotonic() - t < window]
        _tries[key] = recent
        if len(recent) >= limit:
            raise HTTPException(429, "Too many attempts. Wait five minutes and try again.")


def failed(key: str) -> None:
    with _lock:
        _tries.setdefault(key, []).append(time.monotonic())


def cleared(key: str) -> None:
    with _lock:
        _tries.pop(key, None)


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def sign_in(db: Session, user: User, response: Response) -> None:
    token = secrets.token_urlsafe(32)
    db.add(Login(token=_digest(token), user_id=user.id, expires=now() + dt.timedelta(days=SESSION_DAYS)))
    db.commit()
    response.set_cookie(COOKIE, token, max_age=SESSION_DAYS * 86400, httponly=True, samesite="lax", secure=SECURE_COOKIE, path="/")


def sign_out(db: Session, request: Request, response: Response) -> None:
    row = db.get(Login, _digest(request.cookies.get(COOKIE, "")))
    if row:
        db.delete(row)
        db.commit()
    response.delete_cookie(COOKIE, path="/")


def optional_user(request: Request, db: Annotated[Session, Depends(get_db)]) -> User | None:
    token = request.cookies.get(COOKIE)
    row = db.get(Login, _digest(token)) if token else None
    if not row or row.expires < now():
        return None
    return db.get(User, row.user_id)


def current_user(user: Annotated[User | None, Depends(optional_user)]) -> User:
    if not user:
        raise HTTPException(401, "Sign in to continue.")
    return user


def same_site(request: Request) -> None:
    """Changes need a header that another website cannot send. This stops cross-site requests."""
    if request.url.path.startswith("/api/v1/"):  # no cookies are read there, only the key counts
        return
    if request.method not in {"GET", "HEAD", "OPTIONS"} and request.headers.get("x-tunerace") != "1":
        raise HTTPException(403, "This request did not come from the TuneRace app.")


Me = Annotated[User, Depends(current_user)]
Db = Annotated[Session, Depends(get_db)]


def new_key() -> tuple[str, str]:
    """A key for programs, and what is stored of it."""
    key = "tr_" + secrets.token_urlsafe(30)
    return key, _digest(key)


def key_user(request: Request, db: Annotated[Session, Depends(get_db)]) -> User:
    """Programs send ``Authorization: Bearer tr_...`` instead of a login cookie."""
    kind, _, key = request.headers.get("authorization", "").partition(" ")
    user = db.query(User).filter(User.key_hash == _digest(key)).first() if kind.lower() == "bearer" and key else None
    if not user:
        raise HTTPException(401, "The API key is missing or not valid.")
    return user


KeyUser = Annotated[User, Depends(key_user)]
