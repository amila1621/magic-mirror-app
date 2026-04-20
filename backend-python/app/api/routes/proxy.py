"""
Unsplash API proxy endpoints

Keeps the Unsplash access key server-side so it is never bundled into the
mobile app.  All endpoints require a valid JWT (get_current_user) and are
rate-limited to protect the Unsplash quota.
"""

from fastapi import APIRouter, Depends, HTTPException, Request, status
from typing import Any

import httpx

from app.api.dependencies.auth import get_current_user
from app.core.config import get_settings
from app.core.limiter import limiter
from app.models.user import User

router = APIRouter()
settings = get_settings()

UNSPLASH_API_URL = "https://api.unsplash.com"


@router.get("/search")
@limiter.limit("30/minute")
async def search_photos(
    request: Request,
    query: str,
    per_page: int = 12,
    page: int = 1,
    orientation: str = "portrait",
    content_filter: str = "high",
    current_user: User = Depends(get_current_user),
) -> Any:
    """
    Proxy GET /search/photos to Unsplash.

    Used by StyleInspirationScreen (fetchStyleInspiration) via unsplashService.
    Returns the Unsplash JSON response as-is so the frontend shape is unchanged.
    """
    if not settings.UNSPLASH_ACCESS_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unsplash integration is not configured",
        )

    async with httpx.AsyncClient(timeout=15.0) as client:
        try:
            resp = await client.get(
                f"{UNSPLASH_API_URL}/search/photos",
                params={
                    "query": query,
                    "per_page": per_page,
                    "page": page,
                    "orientation": orientation,
                    "content_filter": content_filter,
                },
                headers={"Authorization": f"Client-ID {settings.UNSPLASH_ACCESS_KEY}"},
            )
            resp.raise_for_status()
        except httpx.HTTPStatusError as exc:
            raise HTTPException(
                status_code=exc.response.status_code,
                detail="Upstream Unsplash error",
            )
        except httpx.RequestError:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not reach Unsplash",
            )

    return resp.json()


@router.get("/random")
@limiter.limit("30/minute")
async def random_photos(
    request: Request,
    query: str = "fashion style outfit",
    count: int = 10,
    orientation: str = "portrait",
    current_user: User = Depends(get_current_user),
) -> Any:
    """
    Proxy GET /photos/random to Unsplash.

    Used by ColorTrendsScreen (fetchFashionCollection) via unsplashService.
    Returns the Unsplash JSON response as-is so the frontend shape is unchanged.
    """
    if not settings.UNSPLASH_ACCESS_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unsplash integration is not configured",
        )

    async with httpx.AsyncClient(timeout=15.0) as client:
        try:
            resp = await client.get(
                f"{UNSPLASH_API_URL}/photos/random",
                params={
                    "query": query,
                    "count": count,
                    "orientation": orientation,
                },
                headers={"Authorization": f"Client-ID {settings.UNSPLASH_ACCESS_KEY}"},
            )
            resp.raise_for_status()
        except httpx.HTTPStatusError as exc:
            raise HTTPException(
                status_code=exc.response.status_code,
                detail="Upstream Unsplash error",
            )
        except httpx.RequestError:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not reach Unsplash",
            )

    return resp.json()
