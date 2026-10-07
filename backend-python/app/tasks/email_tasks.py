"""
Email notification Celery tasks.

Each task calls the async email_service function via asyncio.run().
Tasks return {"status": "sent"|"failed", "recipient": email}.
"""

import asyncio
import logging
from typing import Any, Dict, List

from celery import current_task

from app.core.celery import celery_app
from app.services import email_service

logger = logging.getLogger(__name__)


@celery_app.task(name="email_tasks.send_welcome_email", bind=True, max_retries=3)
def send_welcome_email(self, user_email: str, user_name: str):
    try:
        sent = asyncio.run(email_service.send_welcome_email(user_email, user_name))
        return {"status": "sent" if sent else "skipped", "recipient": user_email}
    except Exception as exc:
        logger.error("send_welcome_email failed for %s: %s", user_email, exc)
        raise self.retry(exc=exc, countdown=60)


@celery_app.task(name="email_tasks.send_analysis_complete", bind=True, max_retries=3)
def send_analysis_complete(self, user_email: str, outfit_id: int, analysis_summary: Dict[str, Any]):
    try:
        sent = asyncio.run(email_service.send_analysis_complete_email(
            user_email,
            outfit_id,
            analysis_summary.get("overall_rating", 0),
            analysis_summary.get("style_category", "Unknown"),
        ))
        return {"status": "sent" if sent else "skipped", "recipient": user_email, "outfit_id": outfit_id}
    except Exception as exc:
        logger.error("send_analysis_complete failed for outfit %s: %s", outfit_id, exc)
        raise self.retry(exc=exc, countdown=60)


@celery_app.task(name="email_tasks.send_style_insights_weekly", bind=True, max_retries=3)
def send_style_insights_weekly(self, user_email: str, insights: Dict[str, Any]):
    try:
        sent = asyncio.run(email_service.send_weekly_insights_email(
            user_email,
            insights.get("total_outfits", 0),
            insights.get("top_colors", []),
            insights.get("recommendations", []),
        ))
        return {"status": "sent" if sent else "skipped", "recipient": user_email}
    except Exception as exc:
        logger.error("send_style_insights_weekly failed for %s: %s", user_email, exc)
        raise self.retry(exc=exc, countdown=60)


@celery_app.task(name="email_tasks.send_password_reset", bind=True, max_retries=3)
def send_password_reset(self, user_email: str, reset_token: str):
    try:
        sent = asyncio.run(email_service.send_password_reset_email(user_email, reset_token))
        return {"status": "sent" if sent else "skipped", "recipient": user_email}
    except Exception as exc:
        logger.error("send_password_reset failed for %s: %s", user_email, exc)
        raise self.retry(exc=exc, countdown=60)


@celery_app.task(name="email_tasks.send_premium_upgrade_confirmation", bind=True, max_retries=3)
def send_premium_upgrade_confirmation(self, user_email: str, plan_name: str):
    try:
        sent = asyncio.run(email_service.send_premium_upgrade_email(user_email, plan_name))
        return {"status": "sent" if sent else "skipped", "recipient": user_email, "plan_name": plan_name}
    except Exception as exc:
        logger.error("send_premium_upgrade_confirmation failed for %s: %s", user_email, exc)
        raise self.retry(exc=exc, countdown=60)


@celery_app.task(name="email_tasks.send_activation_reminders_batch", bind=True, max_retries=2)
def send_activation_reminders_batch(self):
    """Daily task: find users registered ~3 days ago with 0 analyses, send re-engagement email."""
    from datetime import datetime, timezone, timedelta
    from sqlalchemy import select
    from app.core.database import AsyncSessionLocal
    from app.models.user import User

    async def _run():
        async with AsyncSessionLocal() as db:
            cutoff_start = datetime.now(timezone.utc) - timedelta(days=3, hours=1)
            cutoff_end   = datetime.now(timezone.utc) - timedelta(days=2, hours=23)
            stmt = select(User).where(
                User.created_at >= cutoff_start,
                User.created_at <= cutoff_end,
                User.total_analyses_count == 0,
                User.is_active == True,
                User.email_verified_at.isnot(None),
            )
            result = await db.execute(stmt)
            users = result.scalars().all()
            logger.info("Activation reminder: found %d eligible users", len(users))
            sent = 0
            for user in users:
                ok = await email_service.send_activation_reminder_email(user.email, user.name)
                if ok:
                    sent += 1
            return {"eligible": len(users), "sent": sent}

    try:
        result = asyncio.run(_run())
        return result
    except Exception as exc:
        logger.error("send_activation_reminders_batch failed: %s", exc)
        raise self.retry(exc=exc, countdown=300)


@celery_app.task(name="email_tasks.send_batch_notifications")
def send_batch_notifications(notifications: List[Dict[str, Any]]):
    results = []
    for notification in notifications:
        try:
            email_type = notification.get("type")
            if email_type == "welcome":
                result = send_welcome_email.delay(
                    notification["user_email"], notification["user_name"]
                )
            elif email_type == "analysis_complete":
                result = send_analysis_complete.delay(
                    notification["user_email"],
                    notification["outfit_id"],
                    notification["analysis_summary"],
                )
            elif email_type == "weekly_insights":
                result = send_style_insights_weekly.delay(
                    notification["user_email"], notification["insights"]
                )
            elif email_type == "premium_upgrade":
                result = send_premium_upgrade_confirmation.delay(
                    notification["user_email"], notification["plan_name"]
                )
            else:
                raise ValueError(f"Unknown email type: {email_type}")

            results.append({
                "type": email_type,
                "recipient": notification["user_email"],
                "task_id": result.id,
                "status": "queued",
            })
        except Exception as e:
            logger.error("Failed to queue %s email: %s", notification.get("type"), e)
            results.append({
                "type": notification.get("type", "unknown"),
                "recipient": notification.get("user_email", "unknown"),
                "task_id": None,
                "status": "failed",
                "error": str(e),
            })

    return {
        "batch_id": current_task.request.id,
        "total_notifications": len(notifications),
        "queued_count": len([r for r in results if r["status"] == "queued"]),
        "results": results,
    }
