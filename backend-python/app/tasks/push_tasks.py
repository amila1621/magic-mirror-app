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
        from app.services.push_notification_service import (
            send_push_notifications_batch,
            verify_push_receipts,
        )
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

            if not users:
                return {"sent": 0, "failed": 0, "total_eligible": 0}

            push_tokens = [user.push_token for user in users]

            batch_result = await send_push_notifications_batch(
                push_tokens=push_tokens,
                title="Your Weekly Style Report is ready 📊",
                body="See your best outfit, score trends, and your tip for next week.",
                data={"type": "weekly_report", "screen": "WeeklyReport"}
            )

            if batch_result["tickets"]:
                await verify_push_receipts(batch_result["tickets"])

            logger.info(
                f"Weekly summaries: {batch_result['sent']} sent, "
                f"{batch_result['failed']} failed out of {len(users)} users"
            )
            return {
                "sent": batch_result["sent"],
                "failed": batch_result["failed"],
                "total_eligible": len(users),
            }

    return asyncio.run(_run())
