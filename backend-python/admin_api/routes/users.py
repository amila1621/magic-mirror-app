"""
Admin user management routes.

GET    /users                 — paginated list with outfit count
GET    /users/{user_id}       — full detail
PATCH  /users/{user_id}/tier  — upgrade / downgrade subscription
DELETE /users/{user_id}       — hard delete (cascade via SQLAlchemy)
"""

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, delete

from app.core.database import get_db
from app.models.user import User
from app.models.outfit import Outfit
from admin_api.auth import require_admin_key
from admin_api.audit import log_action
from admin_api.schemas import (
    AdminUserRow,
    AdminUserDetail,
    AdminUserListResponse,
    AdminTierUpdate,
)

router = APIRouter()

VALID_TIERS = {"free", "monthly", "annual"}
VALID_STATUSES = {"none", "active", "cancelled", "expired", "canceling", "past_due"}


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------

async def _user_detail(db: AsyncSession, user: User) -> AdminUserDetail:
    """Build AdminUserDetail for a user, fetching outfit stats."""
    outfit_stats = await db.execute(
        select(
            func.count(Outfit.id).label("cnt"),
            func.max(Outfit.created_at).label("last_at"),
        ).where(Outfit.user_id == user.id)
    )
    row = outfit_stats.one()
    return AdminUserDetail(
        id=user.id,
        name=user.name,
        email=user.email,
        is_premium=user.is_premium,
        subscription_tier=user.subscription_tier,
        subscription_status=user.subscription_status,
        outfit_count=row.cnt or 0,
        created_at=user.created_at,
        is_active=user.is_active,
        role=user.role,
        updated_at=user.updated_at,
        premium_expires_at=user.premium_expires_at,
        provider=user.provider,
        country=user.country,
        city=user.city,
        last_outfit_at=row.last_at,
    )


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get(
    "/users",
    response_model=AdminUserListResponse,
    dependencies=[Depends(require_admin_key)],
    summary="List all users",
)
async def list_users(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    search: Optional[str] = Query(default=None, max_length=100),
    tier: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    offset = (page - 1) * page_size

    # Subquery: outfit count per user (avoids N+1)
    outfit_count_sq = (
        select(Outfit.user_id, func.count(Outfit.id).label("outfit_count"))
        .group_by(Outfit.user_id)
        .subquery()
    )

    base_query = (
        select(User, func.coalesce(outfit_count_sq.c.outfit_count, 0).label("outfit_count"))
        .outerjoin(outfit_count_sq, User.id == outfit_count_sq.c.user_id)
    )

    if search:
        like = f"%{search}%"
        base_query = base_query.where(
            User.name.ilike(like) | User.email.ilike(like)
        )
    if tier and tier in VALID_TIERS:
        base_query = base_query.where(User.subscription_tier == tier)

    # Total count before pagination
    count_query = select(func.count()).select_from(base_query.subquery())
    total = (await db.execute(count_query)).scalar_one()

    # Paginated results, newest first
    result = await db.execute(
        base_query.order_by(User.created_at.desc()).offset(offset).limit(page_size)
    )
    rows = result.all()

    users = [
        AdminUserRow(
            id=user.id,
            name=user.name,
            email=user.email,
            is_premium=user.is_premium,
            subscription_tier=user.subscription_tier,
            subscription_status=user.subscription_status,
            outfit_count=outfit_count,
            created_at=user.created_at,
            is_active=user.is_active,
        )
        for user, outfit_count in rows
    ]

    return AdminUserListResponse(
        users=users,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=max(1, (total + page_size - 1) // page_size),
    )


@router.get(
    "/users/{user_id}",
    response_model=AdminUserDetail,
    dependencies=[Depends(require_admin_key)],
    summary="Get user detail",
)
async def get_user(user_id: int, db: AsyncSession = Depends(get_db)):
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return await _user_detail(db, user)


@router.patch(
    "/users/{user_id}/tier",
    response_model=AdminUserDetail,
    dependencies=[Depends(require_admin_key)],
    summary="Upgrade or downgrade user subscription tier",
)
async def update_user_tier(
    user_id: int,
    payload: AdminTierUpdate,
    db: AsyncSession = Depends(get_db),
):
    if payload.subscription_tier not in VALID_TIERS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"subscription_tier must be one of {sorted(VALID_TIERS)}",
        )
    if payload.subscription_status not in VALID_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"subscription_status must be one of {sorted(VALID_STATUSES)}",
        )

    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    old_tier = user.subscription_tier
    old_premium = user.is_premium

    user.is_premium = payload.is_premium
    user.subscription_tier = payload.subscription_tier
    user.subscription_status = payload.subscription_status

    await db.commit()
    await db.refresh(user)

    log_action(
        action="tier_update",
        target_user_id=user_id,
        detail={
            "old_tier": old_tier,
            "old_premium": old_premium,
            "new_tier": payload.subscription_tier,
            "new_premium": payload.is_premium,
            "new_status": payload.subscription_status,
        },
    )

    return await _user_detail(db, user)


@router.delete(
    "/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin_key)],
    summary="Hard delete a user",
)
async def delete_user(user_id: int, db: AsyncSession = Depends(get_db)):
    """
    Hard delete. The TUI enforces 'type DELETE to confirm' before calling this.
    SQLAlchemy cascade='all, delete-orphan' on User relationships handles
    outfits, wardrobe_items, style_preferences, feature_quotas automatically.
    """
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    log_action(
        action="user_delete",
        target_user_id=user_id,
        detail={"email": user.email, "was_premium": user.is_premium, "name": user.name},
    )

    await db.delete(user)
    await db.commit()
