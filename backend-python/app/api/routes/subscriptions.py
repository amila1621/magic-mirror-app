"""
Subscription management endpoints

Provides:
- GET  /status                    — current user subscription status and feature limits
- GET  /config                    — Stripe publishable key for frontend StripeProvider
- POST /create-payment-intent     — create Stripe subscription, return client_secret
- POST /cancel                    — cancel subscription via Stripe (cancel_at_period_end)
- GET  /portal                    — Stripe Billing Portal URL for self-serve management
- POST /webhook/stripe            — Stripe event webhook (public, signature-verified)
"""

import asyncio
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
from app.models.user import User
from app.services import stripe_service

logger = logging.getLogger(__name__)
router = APIRouter()


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class CreatePaymentIntentRequest(BaseModel):
    plan: str  # "monthly" | "annual"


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
# GET /config
# ---------------------------------------------------------------------------

@router.get(
    "/config",
    response_model=Dict[str, Any],
    summary="Stripe client config",
    description="Return the Stripe publishable key. No auth required — publishable key is safe to expose.",
)
async def get_stripe_config() -> Dict[str, Any]:
    """Return Stripe publishable key. Never exposes the secret key."""
    settings = get_settings()
    return {"publishable_key": settings.STRIPE_PUBLISHABLE_KEY or ""}


# ---------------------------------------------------------------------------
# POST /create-payment-intent
# ---------------------------------------------------------------------------

@router.post(
    "/create-payment-intent",
    response_model=Dict[str, Any],
    summary="Create Stripe subscription",
    description="Creates a Stripe Subscription and returns the client_secret for the Payment Sheet",
)
async def create_payment_intent(
    request: CreatePaymentIntentRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Create an incomplete Stripe Subscription and return the client_secret."""
    settings = get_settings()

    if request.plan == "annual":
        price_id = settings.STRIPE_PRICE_ANNUAL
    else:
        price_id = settings.STRIPE_PRICE_MONTHLY

    if not price_id:
        raise HTTPException(
            status_code=503,
            detail="Subscription pricing not configured. Contact support.",
        )

    try:
        customer_id = await stripe_service.get_or_create_customer(current_user, db)
        result = stripe_service.create_subscription(customer_id, price_id)
        return result
    except stripe.StripeError as e:
        logger.exception("Stripe error: %s", e)
        raise HTTPException(status_code=400, detail="Payment processing failed. Please try again.")


# ---------------------------------------------------------------------------
# POST /cancel
# ---------------------------------------------------------------------------

@router.post(
    "/cancel",
    response_model=Dict[str, Any],
    summary="Cancel subscription",
    description="Cancel via Stripe (cancel_at_period_end=True) and mark subscription as canceling",
)
async def cancel_subscription(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Cancel the authenticated user's Stripe subscription at period end."""
    if current_user.stripe_subscription_id:
        try:
            stripe_service.cancel_subscription(current_user.stripe_subscription_id)
        except stripe.StripeError as e:
            logger.exception("Stripe error: %s", e)
            raise HTTPException(status_code=400, detail="Subscription cancellation failed. Please try again.")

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
# GET /portal
# ---------------------------------------------------------------------------

@router.get(
    "/portal",
    response_model=Dict[str, Any],
    summary="Stripe Billing Portal",
    description="Return a Stripe Billing Portal URL for self-serve subscription management",
)
async def get_billing_portal(
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    """Generate a Stripe Billing Portal session URL."""
    if not current_user.stripe_customer_id:
        raise HTTPException(
            status_code=400,
            detail="No Stripe customer found. Please subscribe first.",
        )

    try:
        portal_url = stripe_service.create_customer_portal_session(
            current_user.stripe_customer_id,
            return_url="fashioninsight://subscription",
        )
        return {"url": portal_url}
    except stripe.StripeError as e:
        logger.exception("Stripe error: %s", e)
        raise HTTPException(status_code=400, detail="Unable to open billing portal. Please try again.")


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
