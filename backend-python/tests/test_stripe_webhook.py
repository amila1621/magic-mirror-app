"""
Stripe webhook signature handling (app/api/routes/subscriptions.py).

A request with a missing or wrong Stripe-Signature must get 400, not 500.
stripe 8.x exposes SignatureVerificationError under ``stripe.error``; the
route used ``stripe.errors``, which raised AttributeError while handling the
failed check. These requests fail before any database query.
"""

import json
import time

import httpx
import pytest
import stripe

WEBHOOK = "/api/v1/subscriptions/webhook/stripe"
SECRET = "whsec_test_" + "x" * 24


@pytest.fixture
def stripe_secret(monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "STRIPE_WEBHOOK_SECRET", SECRET)
    return SECRET


async def _post(body: bytes, headers: dict) -> httpx.Response:
    from app.main import app

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
        return await client.post(WEBHOOK, content=body, headers=headers)


def test_signature_error_class_exists_where_the_route_catches_it():
    assert issubclass(stripe.error.SignatureVerificationError, Exception)


@pytest.mark.asyncio
async def test_missing_signature_is_400(stripe_secret, no_rate_limit):
    response = await _post(b"{}", {"Content-Type": "application/json"})
    assert response.status_code == 400
    assert response.json()["detail"] == "Webhook signature invalid."


@pytest.mark.asyncio
async def test_wrong_signature_is_400(stripe_secret, no_rate_limit):
    body = json.dumps({"id": "evt_1", "type": "customer.subscription.created"}).encode()
    headers = {
        "Content-Type": "application/json",
        "Stripe-Signature": f"t={int(time.time())},v1={'0' * 64}",
    }
    response = await _post(body, headers)
    assert response.status_code == 400
