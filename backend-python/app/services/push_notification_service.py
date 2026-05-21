"""
Push notification service using Expo Push API.
Does NOT require Firebase directly — uses Expo's notification infrastructure.
"""
import httpx
import logging
from typing import Optional
from datetime import date

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


async def send_push_notification(
    push_token: str,
    title: str,
    body: str,
    data: Optional[dict] = None
) -> bool:
    """Send a single push notification via Expo Push API."""
    if not push_token or not push_token.startswith("ExponentPushToken"):
        logger.warning(f"Invalid push token format: {push_token[:20] if push_token else 'None'}...")
        return False

    payload = {
        "to": push_token,
        "title": title,
        "body": body,
        "sound": "default",
        "data": data or {},
    }

    try:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                EXPO_PUSH_URL,
                json=payload,
                headers={"Content-Type": "application/json"},
                timeout=10.0
            )
            result = response.json()
            if result.get("data", {}).get("status") == "ok":
                logger.info(f"Push notification sent successfully to {push_token[:20]}...")
                return True
            else:
                logger.warning(f"Push notification failed: {result}")
                return False
    except Exception as e:
        logger.error(f"Error sending push notification: {e}")
        return False


async def send_daily_reminder_to_users(db) -> dict:
    """
    Send daily outfit reminder to all users who:
    1. Have push notifications enabled
    2. Have a valid push token
    3. Have NOT analysed an outfit today
    """
    from sqlalchemy import select, and_
    from app.models.user import User

    today = date.today()

    stmt = select(User).where(
        and_(
            User.push_notifications_enabled == True,
            User.push_token.isnot(None),
            (User.last_analysis_date.is_(None)) | (User.last_analysis_date < today)
        )
    )
    result = await db.execute(stmt)
    users = result.scalars().all()

    sent = 0
    failed = 0

    for user in users:
        success = await send_push_notification(
            push_token=user.push_token,
            title="What are you wearing today? 👗",
            body="Analyse your outfit and keep your streak going!",
            data={"type": "daily_reminder", "screen": "Camera"}
        )
        if success:
            sent += 1
        else:
            failed += 1

    logger.info(f"Daily reminders: {sent} sent, {failed} failed out of {len(users)} users")
    return {"sent": sent, "failed": failed, "total_eligible": len(users)}
