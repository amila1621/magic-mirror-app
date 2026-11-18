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
from sqlalchemy import select, func, delete, case

from app.core.database import get_db
from app.models.user import User
from app.models.outfit import Outfit
from app.models.feature_usage import FeatureUsage, UsageStatus
from app.models.feature_quota import FeatureType
from admin_api.auth import require_admin_key
from admin_api.audit import log_action
from admin_api.schemas import (
    AdminUserRow,
    AdminUserDetail,
    AdminUserListResponse,
    AdminTierUpdate,
    AdminUserAnalysesResponse,
)

router = APIRouter()

VALID_TIERS = {"free", "monthly", "annual"}
VALID_STATUSES = {"none", "active", "cancelled", "expired", "canceling", "past_due"}


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------

async def _user_detail(db: AsyncSession, user: User) -> AdminUserDetail:
    """Build AdminUserDetail, counting analyses from feature_usage (reliable) and last outfit from outfits."""
    analysis_stats = await db.execute(
        select(func.count(FeatureUsage.id).label("cnt"))
        .where(FeatureUsage.user_id == user.id, FeatureUsage.status == UsageStatus.COMPLETED)
    )
    last_outfit = await db.execute(
        select(func.max(Outfit.created_at).label("last_at")).where(Outfit.user_id == user.id)
    )
    return AdminUserDetail(
        id=user.id,
        name=user.name,
        email=user.email,
        is_premium=user.is_premium,
        subscription_tier=user.subscription_tier,
        subscription_status=user.subscription_status,
        analysis_count=analysis_stats.scalar_one() or 0,
        created_at=user.created_at,
        is_active=user.is_active,
        role=user.role,
        updated_at=user.updated_at,
        premium_expires_at=user.premium_expires_at,
        provider=user.provider,
        country=user.country,
        city=user.city,
        last_outfit_at=last_outfit.scalar_one(),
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

    # Subquery: completed analysis count per user from feature_usage (avoids N+1)
    analysis_count_sq = (
        select(FeatureUsage.user_id, func.count(FeatureUsage.id).label("analysis_count"))
        .where(FeatureUsage.status == UsageStatus.COMPLETED)
        .group_by(FeatureUsage.user_id)
        .subquery()
    )

    base_query = (
        select(User, func.coalesce(analysis_count_sq.c.analysis_count, 0).label("analysis_count"))
        .outerjoin(analysis_count_sq, User.id == analysis_count_sq.c.user_id)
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
            analysis_count=analysis_count,
            created_at=user.created_at,
            is_active=user.is_active,
        )
        for user, analysis_count in rows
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


@router.get(
    "/users/{user_id}/analyses",
    response_model=AdminUserAnalysesResponse,
    dependencies=[Depends(require_admin_key)],
    summary="Per-feature analysis breakdown for a user",
)
async def get_user_analyses(user_id: int, db: AsyncSession = Depends(get_db)):
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    row = (await db.execute(
        select(
            func.sum(case((FeatureUsage.feature_type == FeatureType.QUICK_SCORE, 1), else_=0)).label("quick_score"),
            func.sum(case((FeatureUsage.feature_type == FeatureType.DETAILED_ANALYSIS, 1), else_=0)).label("detailed"),
            func.sum(case((FeatureUsage.feature_type == FeatureType.STYLE_SEARCH, 1), else_=0)).label("style_search"),
            func.sum(case((FeatureUsage.feature_type == FeatureType.VIRTUAL_TRYON, 1), else_=0)).label("virtual_tryon"),
            func.sum(case((FeatureUsage.feature_type == FeatureType.CHAT, 1), else_=0)).label("chat"),
            func.sum(case((FeatureUsage.status == UsageStatus.COMPLETED, 1), else_=0)).label("completed"),
            func.sum(case((FeatureUsage.status == UsageStatus.FAILED, 1), else_=0)).label("failed"),
            func.coalesce(func.sum(FeatureUsage.tokens_used), 0).label("tokens"),
            func.coalesce(func.sum(FeatureUsage.cost), 0.0).label("cost"),
        ).where(FeatureUsage.user_id == user_id)
    )).one()

    return AdminUserAnalysesResponse(
        quick_score=row.quick_score or 0,
        detailed_analysis=row.detailed or 0,
        style_search=row.style_search or 0,
        virtual_tryon=row.virtual_tryon or 0,
        chat=row.chat or 0,
        total_completed=row.completed or 0,
        total_failed=row.failed or 0,
        total_tokens_used=int(row.tokens or 0),
        total_cost_usd=float(row.cost or 0),
    )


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
