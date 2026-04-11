"""
GET /stats — aggregate counts for the admin dashboard.
Single query using conditional aggregation — no N+1.
"""

from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, case

from app.core.database import get_db
from app.models.user import User
from app.models.outfit import Outfit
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

    # Single query: all user aggregate stats via conditional SUM
    user_stats = await db.execute(
        select(
            func.count(User.id).label("total"),
            func.sum(case((User.is_premium == True, 1), else_=0)).label("premium"),
            func.sum(case((User.is_premium == False, 1), else_=0)).label("free"),
            func.sum(case((User.is_active == True, 1), else_=0)).label("active"),
            func.sum(case((User.is_active == False, 1), else_=0)).label("inactive"),
            func.sum(case((User.created_at >= today_start, 1), else_=0)).label("today"),
            func.sum(case((User.created_at >= week_start, 1), else_=0)).label("this_week"),
        )
    )
    row = user_stats.one()

    outfit_count = await db.execute(select(func.count(Outfit.id)))
    total_outfits = outfit_count.scalar_one()

    return AdminStatsResponse(
        total_users=row.total or 0,
        free_users=row.free or 0,
        premium_users=row.premium or 0,
        active_users=row.active or 0,
        inactive_users=row.inactive or 0,
        signups_today=row.today or 0,
        signups_this_week=row.this_week or 0,
        total_outfits=total_outfits,
    )
