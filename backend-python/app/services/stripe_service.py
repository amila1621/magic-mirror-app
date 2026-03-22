"""
Stripe service — customer management, subscriptions, and billing portal.
"""
import stripe
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.user import User


def _get_stripe():
    settings = get_settings()
    stripe.api_key = settings.STRIPE_SECRET_KEY
    return stripe


async def get_or_create_customer(user: User, db: AsyncSession) -> str:
    """Return existing Stripe customer ID or create a new one and save it to DB."""
    if user.stripe_customer_id:
        return user.stripe_customer_id

    s = _get_stripe()
    customer = s.Customer.create(
        email=user.email,
        metadata={"user_id": str(user.id)},
    )
    user.stripe_customer_id = customer.id
    db.add(user)
    await db.commit()
    return customer.id


def create_subscription(customer_id: str, price_id: str) -> dict:
    """
    Create an incomplete Stripe Subscription and return the client_secret
    needed by the frontend Payment Sheet to collect payment details.
    """
    s = _get_stripe()
    subscription = s.Subscription.create(
        customer=customer_id,
        items=[{"price": price_id}],
        payment_behavior="default_incomplete",
        payment_settings={"save_default_payment_method": "on_subscription"},
        expand=["latest_invoice.payment_intent"],
    )
    client_secret = subscription.latest_invoice.payment_intent.client_secret
    return {
        "subscription_id": subscription.id,
        "client_secret": client_secret,
    }


def cancel_subscription(stripe_subscription_id: str) -> None:
    """Cancel at period end — user keeps access until the current period expires."""
    s = _get_stripe()
    s.Subscription.modify(
        stripe_subscription_id,
        cancel_at_period_end=True,
    )


def get_subscription(stripe_subscription_id: str):
    """Retrieve a Stripe Subscription object."""
    s = _get_stripe()
    return s.Subscription.retrieve(stripe_subscription_id)


def create_customer_portal_session(customer_id: str, return_url: str) -> str:
    """Create a Stripe Billing Portal session and return the session URL."""
    s = _get_stripe()
    session = s.billing_portal.Session.create(
        customer=customer_id,
        return_url=return_url,
    )
    return session.url
