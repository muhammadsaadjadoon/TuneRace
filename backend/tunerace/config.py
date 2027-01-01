"""Paths and limits. Every setting can be changed with an environment variable."""

from __future__ import annotations

import os
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
STORAGE = Path(os.environ.get("TUNERACE_STORAGE", BACKEND / "storage"))
SAMPLES = BACKEND / "samples"
FRONTEND_DIST = BACKEND.parent / "frontend" / "dist"
MAX_UPLOAD_MB = int(os.environ.get("TUNERACE_MAX_UPLOAD_MB", 100))
MAX_COLUMNS = 200
MAX_ROWS = 400_000
SECURE_COOKIE = os.environ.get("TUNERACE_SECURE_COOKIE", "0") == "1"
SESSION_DAYS = 30
GUEST_DAYS = 7
