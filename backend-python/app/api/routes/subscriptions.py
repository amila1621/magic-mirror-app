"""
Subscription management endpoints

Provides:
- GET  /status                    — current user subscription status and feature limits
- POST /cancel                    — cancel subscription (cancel_at_period_end)
- POST /webhook/stripe            — Stripe event webhook (public, signature-verified)
- POST /webhook/revenuecat        — RevenueCat subscription lifecycle webhook
"""

import asyncio
import hmac
import logging
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies.auth import get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.core.limiter import limiter
from app.models.user import User

logger = logging.getLogger(__name__)
router = APIRouter()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _feature_limits(is_premium: bool) -> Dict[str, Dict[str, Any]]:
    """Return feature limit definitions based on subscription tier."""
    if is_premium:
        return {
            "quick_score":        {"limit": 999, "period": "daily"},
            "detailed_analysis":  {"limit": 999, "period": "monthly"},
            "style_search":       {"limit": 999, "period": "daily"},
            "virtual_tryon":      {"limit": 10,  "period": "monthly"},
            "chat":               {"limit": 999, "period": "daily"},
        }
    return {
        "quick_score":        {"limit": 5,  "period": "daily"},
        "detailed_analysis":  {"limit": 3,  "period": "monthly"},
        "style_search":       {"limit": 10, "period": "daily"},
        "virtual_tryon":      {"limit": 0,  "period": "monthly"},
        "chat":               {"limit": 20, "period": "daily"},
    }


async def _find_user_by_stripe_customer(customer_id: str, db: AsyncSession) -> Optional[User]:
    """Look up a user by their Stripe customer ID."""
    result = await db.execute(
        select(User).where(User.stripe_customer_id == customer_id)
    )
    return result.scalar_one_or_none()


# ---------------------------------------------------------------------------
# GET /config  (public — no auth required)
# ---------------------------------------------------------------------------

@router.get(
    "/config",
    response_model=Dict[str, Any],
    summary="Get Stripe publishable key",
    description="Return the Stripe publishable key for client-side initialisation",
)
async def get_subscription_config() -> Dict[str, Any]:
    settings = get_settings()
    return {"publishable_key": settings.STRIPE_PUBLISHABLE_KEY or ""}


# ---------------------------------------------------------------------------
# GET /status
# ---------------------------------------------------------------------------

@router.get(
    "/status",
    response_model=Dict[str, Any],
    summary="Get subscription status",
    description="Return the current user's subscription tier, status, and per-feature limits",
)
async def get_subscription_status(
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Return subscription status for the authenticated user."""
    expires_at = None
    if current_user.premium_expires_at is not None:
        expires_at = current_user.premium_expires_at.isoformat()

    return {
        "user_id": current_user.id,
        "is_premium": current_user.is_premium,
        "subscription_tier": getattr(current_user, "subscription_tier", "free"),
        "subscription_status": getattr(current_user, "subscription_status", "none"),
        "premium_expires_at": expires_at,
        "features": _feature_limits(current_user.is_premium),
    }


# ---------------------------------------------------------------------------
# POST /cancel
# ---------------------------------------------------------------------------

@router.post(
    "/cancel",
    response_model=Dict[str, Any],
    summary="Cancel subscription",
    description="Cancel via Stripe (cancel_at_period_end=True) and mark subscription as canceling",
)
@limiter.limit("5/minute")
async def cancel_subscription(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Cancel the authenticated user's subscription at period end."""
    current_user.subscription_status = "canceling"
    await db.commit()
    await db.refresh(current_user)

    access_until: Optional[str] = None
    if current_user.premium_expires_at is not None:
        access_until = current_user.premium_expires_at.isoformat()

    return {
        "subscription_status": current_user.subscription_status,
        "access_until": access_until,
    }


# ---------------------------------------------------------------------------
# POST /webhook/stripe
# ---------------------------------------------------------------------------

@router.post(
    "/webhook/stripe",
    summary="Stripe webhook",
    description="Receives Stripe subscription events. No auth required; verified via Stripe signature.",
)
async def stripe_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Handle incoming Stripe subscription lifecycle events."""
    settings = get_settings()
    payload = await request.body()
    sig_header = request.headers.get("stripe-signature", "")

    try:
        event = stripe.Webhook.construct_event(
            payload, sig_header, settings.STRIPE_WEBHOOK_SECRET or ""
        )
    except (ValueError, stripe.errors.SignatureVerificationError) as e:
        logger.warning("Stripe webhook signature verification failed: %s", e)
        raise HTTPException(status_code=400, detail="Webhook signature invalid.")

    event_type: str = event["type"]
    data: Dict[str, Any] = event["data"]["object"]

    if event_type == "customer.subscription.created":
        user = await _find_user_by_stripe_customer(data["customer"], db)
        if user:
            interval = data.get("plan", {}).get("interval", "month")
            period_end = data.get("current_period_end")
            tier = "annual" if interval == "year" else "monthly"
            user.is_premium = True
            user.subscription_tier = tier
            user.subscription_status = "active"
            user.stripe_subscription_id = data["id"]
            if period_end:
                user.premium_expires_at = datetime.fromtimestamp(period_end, tz=timezone.utc)
            db.add(user)
            await db.commit()
            from app.services.email_service import send_premium_upgrade_email
            plan_label = "Annual Premium" if tier == "annual" else "Monthly Premium"
            asyncio.create_task(send_premium_upgrade_email(user.email, plan_label))

    elif event_type == "customer.subscription.updated":
        user = await _find_user_by_stripe_customer(data["customer"], db)
        if user:
            interval = data.get("plan", {}).get("interval", "month")
            period_end = data.get("current_period_end")
            status = data.get("status", "active")
            user.subscription_tier = "annual" if interval == "year" else "monthly"
            user.subscription_status = "canceling" if data.get("cancel_at_period_end") else status
            user.stripe_subscription_id = data["id"]
            if period_end:
                user.premium_expires_at = datetime.fromtimestamp(period_end, tz=timezone.utc)
            db.add(user)
            await db.commit()

    elif event_type == "customer.subscription.deleted":
        user = await _find_user_by_stripe_customer(data["customer"], db)
        if user:
            user.is_premium = False
            user.subscription_tier = "free"
            user.subscription_status = "canceled"
            user.stripe_subscription_id = None
            db.add(user)
            await db.commit()

    elif event_type == "invoice.payment_succeeded":
        customer_id = data.get("customer")
        if customer_id:
            user = await _find_user_by_stripe_customer(customer_id, db)
            if user:
                lines = data.get("lines", {}).get("data", [])
                period_end = lines[0].get("period", {}).get("end") if lines else None
                if period_end:
                    user.premium_expires_at = datetime.fromtimestamp(period_end, tz=timezone.utc)
                user.subscription_status = "active"
                db.add(user)
                await db.commit()

    elif event_type == "invoice.payment_failed":
        customer_id = data.get("customer")
        if customer_id:
            user = await _find_user_by_stripe_customer(customer_id, db)
            if user:
                user.subscription_status = "past_due"
                db.add(user)
                await db.commit()

    else:
        logger.info("Unhandled Stripe event type: %s", event_type)

    return {"received": True}


# ---------------------------------------------------------------------------
# POST /webhook/revenuecat
# ---------------------------------------------------------------------------

@router.post("/webhook/revenuecat", status_code=200)
async def revenuecat_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """Handle RevenueCat subscription lifecycle webhooks."""
    settings = get_settings()
    secret = settings.REVENUECAT_WEBHOOK_SECRET
    if not secret:
        # Unset secret must not mean "no auth": a request without an
        # Authorization header would otherwise match "" and grant premium.
        logger.error("REVENUECAT_WEBHOOK_SECRET is not set; refusing RevenueCat webhook")
        raise HTTPException(status_code=503, detail="Webhook not configured")
    auth_header = request.headers.get("Authorization", "")
    if not hmac.compare_digest(auth_header.encode(), secret.encode()):
        raise HTTPException(status_code=401, detail="Invalid webhook secret")

    body = await request.json()
    event = body.get("event", {})
    event_type = event.get("type")
    app_user_id = event.get("app_user_id")
    product_id = event.get("product_id", "")
    expiration_at_ms = event.get("expiration_at_ms")

    if event_type == "TEST":
        logger.info("RevenueCat TEST event received — no action taken")
        return {"received": True}

    try:
        user_id = int(app_user_id)
    except (TypeError, ValueError):
        logger.warning("RevenueCat webhook: non-integer app_user_id %r, skipping", app_user_id)
        return {"received": True}

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    tier = "annual" if "annual" in product_id.lower() else "monthly"
    expires_at = (
        datetime.fromtimestamp(expiration_at_ms / 1000, tz=timezone.utc)
        if expiration_at_ms else None
    )

    if event_type in ("INITIAL_PURCHASE", "RENEWAL", "UNCANCELLATION"):
        user.is_premium = True
        user.subscription_tier = tier
        user.subscription_status = "active"
        if expires_at:
            user.premium_expires_at = expires_at
    elif event_type == "CANCELLATION":
        user.subscription_status = "canceling"
        if expires_at:
            user.premium_expires_at = expires_at
    elif event_type in ("EXPIRATION",):
        user.is_premium = False
        user.subscription_tier = "free"
        user.subscription_status = "canceled"
    elif event_type == "BILLING_ISSUE":
        user.subscription_status = "past_due"

    await db.commit()
    logger.info(f"RevenueCat webhook: {event_type} for user {user_id}")
    return {"received": True}
