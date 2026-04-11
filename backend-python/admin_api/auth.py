"""
Admin API key authentication — completely separate from main JWT auth.
Uses X-Admin-Key header. Key must match ADMIN_SECRET_KEY env var (min 32 chars).
"""

import os
import secrets
from fastapi import Header, HTTPException, status


ADMIN_SECRET_KEY = os.environ.get("ADMIN_SECRET_KEY", "")

if len(ADMIN_SECRET_KEY) < 32:
    raise RuntimeError(
        "ADMIN_SECRET_KEY must be set and at least 32 characters long. "
        "Generate one with: python -c \"import secrets; print(secrets.token_hex(32))\""
    )


async def require_admin_key(x_admin_key: str = Header(...)) -> None:
    """
    FastAPI dependency. Raises 403 if X-Admin-Key header is absent or wrong.
    Uses secrets.compare_digest to prevent timing attacks.
    """
    if not x_admin_key or not secrets.compare_digest(x_admin_key, ADMIN_SECRET_KEY):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or missing admin key",
        )
