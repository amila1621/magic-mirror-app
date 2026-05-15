"""
Celery tasks for push notifications.
"""
import asyncio
import logging
from app.core.celery import celery_app

logger = logging.getLogger(__name__)


@celery_app.task(name="push_tasks.send_daily_outfit_reminders")
def send_daily_outfit_reminders():
    """Scheduled task: runs daily at 8:00 AM UTC"""
    async def _run():
        from app.services.push_notification_service import send_daily_reminder_to_users
        from app.core.database import async_session_factory
        async with async_session_factory() as db:
            result = await send_daily_reminder_to_users(db)
            return result

    return asyncio.run(_run())


@celery_app.task(name="push_tasks.send_weekly_style_summary")
def send_weekly_style_summary():
    """Scheduled task: runs every Sunday at 9:00 AM UTC"""
    async def _run():
        from app.services.push_notification_service import send_push_notification
        from app.core.database import async_session_factory
        from app.models.user import User
        from sqlalchemy import select, and_

        async with async_session_factory() as db:
            result = await db.execute(
                select(User).where(
                    and_(
                        User.push_notifications_enabled == True,
                        User.push_token.isnot(None),
                    )
                )
            )
            users = result.scalars().all()

            sent = 0
            failed = 0
            for user in users:
                success = await send_push_notification(
                    push_token=user.push_token,
                    title="Your Weekly Style Report is ready 📊",
                    body="See your best outfit, score trends, and your tip for next week.",
                    data={"type": "weekly_report", "screen": "WeeklyReport"}
                )
                if success:
                    sent += 1
                else:
                    failed += 1

            logger.info(f"Weekly summaries: {sent} sent, {failed} failed out of {len(users)} users")
            return {"sent": sent, "failed": failed, "total_eligible": len(users)}

    return asyncio.run(_run())
