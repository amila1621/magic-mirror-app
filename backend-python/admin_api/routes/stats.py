"""
GET /stats — aggregate counts for the admin dashboard.
Uses conditional aggregation to avoid N+1 queries.
"""

from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, case, distinct

from app.core.database import get_db
from app.models.user import User
from app.models.outfit import Outfit
from app.models.feature_usage import FeatureUsage, UsageStatus
from app.models.feature_quota import FeatureType
from admin_api.auth import require_admin_key
from admin_api.schemas import AdminStatsResponse

router = APIRouter()


@router.get(
    "/stats",
    response_model=AdminStatsResponse,
    dependencies=[Depends(require_admin_key)],
    summary="Aggregate stats",
)
async def get_stats(db: AsyncSession = Depends(get_db)):
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    week_start = today_start - timedelta(days=now.weekday())
    seven_days_ago = now - timedelta(days=7)

    # ── Users ──────────────────────────────────────────────────────────────
    user_row = (await db.execute(
        select(
            func.count(User.id).label("total"),
            func.sum(case((User.is_premium == True, 1), else_=0)).label("premium"),
            func.sum(case((User.is_premium == False, 1), else_=0)).label("free"),
            func.sum(case((User.is_active == True, 1), else_=0)).label("active"),
            func.sum(case((User.is_active == False, 1), else_=0)).label("inactive"),
            func.sum(case((User.created_at >= today_start, 1), else_=0)).label("today"),
            func.sum(case((User.created_at >= week_start, 1), else_=0)).label("this_week"),
        )
    )).one()

    # Users with at least one completed analysis in the last 7 days
    users_active_7d = (await db.execute(
        select(func.count(distinct(FeatureUsage.user_id))).where(
            FeatureUsage.status == UsageStatus.COMPLETED,
            FeatureUsage.created_at >= seven_days_ago,
        )
    )).scalar_one()

    # ── Outfits ────────────────────────────────────────────────────────────
    outfit_row = (await db.execute(
        select(
            func.count(Outfit.id).label("total"),
            func.sum(case((Outfit.ai_processing_status == "completed", 1), else_=0)).label("analyzed"),
            func.sum(case((
                (Outfit.ai_processing_status == "completed") & (Outfit.created_at >= today_start),
                1), else_=0)).label("analyzed_today"),
            func.sum(case((
                (Outfit.ai_processing_status == "completed") & (Outfit.created_at >= week_start),
                1), else_=0)).label("analyzed_this_week"),
        )
    )).one()

    # ── Feature usage breakdown (completed only) ───────────────────────────
    usage_row = (await db.execute(
        select(
            func.sum(case((FeatureUsage.feature_type == FeatureType.QUICK_SCORE, 1), else_=0)).label("quick_score"),
            func.sum(case((FeatureUsage.feature_type == FeatureType.DETAILED_ANALYSIS, 1), else_=0)).label("detailed"),
            func.sum(case((FeatureUsage.feature_type == FeatureType.STYLE_SEARCH, 1), else_=0)).label("style_search"),
            func.sum(case((FeatureUsage.feature_type == FeatureType.VIRTUAL_TRYON, 1), else_=0)).label("virtual_tryon"),
            func.sum(case((FeatureUsage.feature_type == FeatureType.CHAT, 1), else_=0)).label("chat"),
            func.coalesce(func.sum(FeatureUsage.cost), 0.0).label("total_cost"),
            func.coalesce(func.sum(FeatureUsage.tokens_used), 0).label("total_tokens"),
        ).where(FeatureUsage.status == UsageStatus.COMPLETED)
    )).one()

    return AdminStatsResponse(
        # Users
        total_users=user_row.total or 0,
        free_users=user_row.free or 0,
        premium_users=user_row.premium or 0,
        active_users=user_row.active or 0,
        inactive_users=user_row.inactive or 0,
        signups_today=user_row.today or 0,
        signups_this_week=user_row.this_week or 0,
        users_active_7d=users_active_7d or 0,
        # Outfits
        total_outfits=outfit_row.total or 0,
        total_outfits_analyzed=outfit_row.analyzed or 0,
        outfits_analyzed_today=outfit_row.analyzed_today or 0,
        outfits_analyzed_this_week=outfit_row.analyzed_this_week or 0,
        # Feature breakdown
        analyses_quick_score=usage_row.quick_score or 0,
        analyses_detailed=usage_row.detailed or 0,
        analyses_style_search=usage_row.style_search or 0,
        analyses_virtual_tryon=usage_row.virtual_tryon or 0,
        analyses_chat=usage_row.chat or 0,
        # Cost & tokens
        total_api_cost_usd=float(usage_row.total_cost or 0),
        total_tokens_used=int(usage_row.total_tokens or 0),
    )
