"""
Streak tracking service.
Called after every successful outfit analysis.
"""
from datetime import date, timedelta
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.user import User
import logging

logger = logging.getLogger(__name__)


class StreakService:

    @staticmethod
    async def update_streak(user: User, db: AsyncSession) -> dict:
        """
        Call this after every successful analysis.
        Updates current_streak, longest_streak, last_analysis_date, total_analyses_count.
        Returns dict with streak info to send back to frontend.
        """
        today = date.today()
        last_date = user.last_analysis_date

        if last_date is None:
            # First ever analysis
            user.current_streak = 1
        elif last_date == today:
            # Already analysed today — no streak change, just increment count
            pass
        elif last_date == today - timedelta(days=1):
            # Analysed yesterday — extend streak
            user.current_streak += 1
        else:
            # Missed one or more days — reset streak
            user.current_streak = 1

        # Update longest streak
        if user.current_streak > user.longest_streak:
            user.longest_streak = user.current_streak

        # Update date and count
        user.last_analysis_date = today
        user.total_analyses_count += 1

        await db.commit()
        await db.refresh(user)

        is_new_milestone = user.current_streak in [3, 7, 14, 30, 60, 100]

        logger.info(
            f"Streak updated for user {user.id}: "
            f"current={user.current_streak}, longest={user.longest_streak}"
        )

        return {
            "current_streak": user.current_streak,
            "longest_streak": user.longest_streak,
            "total_analyses": user.total_analyses_count,
            "is_new_milestone": is_new_milestone,
            "milestone_value": user.current_streak if is_new_milestone else None
        }
