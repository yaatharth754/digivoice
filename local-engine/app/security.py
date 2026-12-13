from __future__ import annotations

import hmac

from fastapi import HTTPException, Request

from .config import settings


def _origin_allowed(origin: str | None) -> bool:
    # Native fetch from a file/Electron shell may omit Origin. Browsers always send it.
    if not origin:
        return True
    return origin.rstrip("/") in settings.allowed_origins


async def guard_request(request: Request) -> None:
    if not _origin_allowed(request.headers.get("origin")):
        raise HTTPException(status_code=403, detail="Origin is not allowed.")
    length = request.headers.get("content-length")
    if length and length.isdigit() and int(length) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Request is too large.")


def require_pairing(request: Request) -> None:
    if not settings.token:
        raise HTTPException(
            status_code=503,
            detail="DIGI_ENGINE_TOKEN is not configured on the local engine.",
        )
    supplied = request.headers.get("x-digi-pairing", "")
    if not hmac.compare_digest(supplied, settings.token):
        raise HTTPException(status_code=401, detail="Pairing token rejected.")
