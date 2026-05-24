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
EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts"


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


async def send_push_notifications_batch(
    push_tokens: list[str],
    title: str,
    body: str,
    data: Optional[dict] = None
) -> dict:
    """
    Send push notifications to multiple users in batches of up to 100 (Expo's limit).

    Collects ticket IDs from the response for subsequent receipt verification.
    Returns dict with 'tickets', 'sent', and 'failed' counts.
    """
    valid_tokens = [
        t for t in push_tokens
        if t and t.startswith("ExponentPushToken")
    ]

    invalid_count = len(push_tokens) - len(valid_tokens)
    if invalid_count:
        logger.warning(f"Filtered {invalid_count} invalid push tokens before batch send")

    if not valid_tokens:
        return {"tickets": [], "sent": 0, "failed": 0}

    messages = [
        {
            "to": token,
            "title": title,
            "body": body,
            "sound": "default",
            "data": data or {},
        }
        for token in valid_tokens
    ]

    all_tickets: list[str] = []
    sent_count = 0
    failed_count = 0

    for i in range(0, len(messages), 100):
        batch = messages[i:i + 100]
        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    EXPO_PUSH_URL,
                    json=batch,
                    headers={"Content-Type": "application/json"},
                    timeout=10.0
                )
                result = response.json()

                for item in result.get("data", []):
                    if item.get("status") == "ok":
                        sent_count += 1
                        ticket_id = item.get("id")
                        if ticket_id:
                            all_tickets.append(ticket_id)
                    elif item.get("status") == "error":
                        failed_count += 1
                        logger.warning(f"Push ticket error in batch: {item}")
                    else:
                        ticket_id = item.get("id")
                        if ticket_id:
                            all_tickets.append(ticket_id)
                        sent_count += 1
        except Exception as e:
            logger.error(f"Error sending push batch chunk {i // 100 + 1}: {e}")
            failed_count += len(batch)

    logger.info(
        f"Batch push: {sent_count} sent, {failed_count} failed, "
        f"{len(all_tickets)} tickets collected"
    )
    return {"tickets": all_tickets, "sent": sent_count, "failed": failed_count}


async def verify_push_receipts(ticket_ids: list[str]) -> dict:
    """
    Verify push notification delivery receipts via Expo Push Receipt API.

    Checks each receipt for error status, logging known error types
    (DeviceNotRegistered, InvalidCredentials) for diagnostic visibility.
    Returns dict with ok/error/device_not_registered/invalid_credentials counts.
    """
    if not ticket_ids:
        return {"ok": 0, "error": 0, "device_not_registered": 0, "invalid_credentials": 0}

    ok_count = 0
    error_count = 0
    device_not_registered = 0
    invalid_credentials = 0

    for i in range(0, len(ticket_ids), 1000):
        batch = ticket_ids[i:i + 1000]
        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    EXPO_RECEIPTS_URL,
                    json={"ids": batch},
                    headers={"Content-Type": "application/json"},
                    timeout=10.0
                )
                result = response.json()
                receipts = result.get("data", {})

                for ticket_id, receipt in receipts.items():
                    if receipt.get("status") == "ok":
                        ok_count += 1
                    elif receipt.get("status") == "error":
                        error_count += 1
                        details = receipt.get("details", {}) or {}
                        error_type = details.get("error")
                        message = receipt.get("message", "")

                        if error_type == "DeviceNotRegistered":
                            device_not_registered += 1
                            logger.warning(
                                f"Device not registered (ticket: {ticket_id}): {message}"
                            )
                        elif error_type == "InvalidCredentials":
                            invalid_credentials += 1
                            logger.warning(
                                f"Invalid credentials (ticket: {ticket_id}): {message}"
                            )
                        else:
                            logger.warning(
                                f"Push receipt error (ticket: {ticket_id}): "
                                f"{error_type} - {message}"
                            )
        except Exception as e:
            logger.error(f"Error verifying push receipts batch {i // 1000 + 1}: {e}")
            error_count += len(batch)

    logger.info(
        f"Push receipts: {ok_count} ok, {error_count} errors "
        f"({device_not_registered} device not registered, "
        f"{invalid_credentials} invalid credentials)"
    )
    return {
        "ok": ok_count,
        "error": error_count,
        "device_not_registered": device_not_registered,
        "invalid_credentials": invalid_credentials,
    }


async def send_daily_reminder_to_users(db) -> dict:
    """
    Send daily outfit reminder to all users who:
    1. Have push notifications enabled
    2. Have a valid push token
    3. Have NOT analysed an outfit today

    Uses batch sending for efficiency and verifies receipts afterward.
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

    if not users:
        return {"sent": 0, "failed": 0, "total_eligible": 0}

    push_tokens = [user.push_token for user in users]

    batch_result = await send_push_notifications_batch(
        push_tokens=push_tokens,
        title="What are you wearing today? 👗",
        body="Analyse your outfit and keep your streak going!",
        data={"type": "daily_reminder", "screen": "Camera"}
    )

    if batch_result["tickets"]:
        await verify_push_receipts(batch_result["tickets"])

    logger.info(
        f"Daily reminders: {batch_result['sent']} sent, "
        f"{batch_result['failed']} failed out of {len(users)} users"
    )
    return {
        "sent": batch_result["sent"],
        "failed": batch_result["failed"],
        "total_eligible": len(users),
    }
