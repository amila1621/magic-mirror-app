"""
Email service for sending verification and password reset emails
"""

import logging
from app.core.config import get_settings

settings = get_settings()
logger = logging.getLogger(__name__)


async def send_verification_email(email: str, code: str) -> bool:
    """Send email verification code to user"""
    if not settings.MAIL_USERNAME or not settings.MAIL_SERVER:
        logger.warning("Email service not configured — skipping verification email to %s", email)
        return False
    try:
        from fastapi_mail import FastMail, MessageSchema, ConnectionConfig
        conf = ConnectionConfig(
            MAIL_USERNAME=settings.MAIL_USERNAME,
            MAIL_PASSWORD=settings.MAIL_PASSWORD,
            MAIL_FROM=settings.MAIL_FROM,
            MAIL_PORT=settings.MAIL_PORT,
            MAIL_SERVER=settings.MAIL_SERVER,
            MAIL_STARTTLS=settings.MAIL_TLS,
            MAIL_SSL_TLS=False,
            USE_CREDENTIALS=True,
        )
        message = MessageSchema(
            subject="Mirror Mirror — Verify your email",
            recipients=[email],
            body=(
                f"Your Mirror Mirror verification code is: {code}\n\n"
                f"This code expires in 15 minutes. If you did not request this, ignore this email."
            ),
            subtype="plain",
        )
        fm = FastMail(conf)
        await fm.send_message(message)
        return True
    except Exception as e:
        logger.error("Failed to send verification email to %s: %s", email, e)
        return False


async def send_password_reset_email(email: str, reset_token: str) -> bool:
    """Send password reset link to user"""
    if not settings.MAIL_USERNAME or not settings.MAIL_SERVER:
        logger.warning("Email service not configured — skipping password reset email to %s", email)
        return False
    try:
        from fastapi_mail import FastMail, MessageSchema, ConnectionConfig
        conf = ConnectionConfig(
            MAIL_USERNAME=settings.MAIL_USERNAME,
            MAIL_PASSWORD=settings.MAIL_PASSWORD,
            MAIL_FROM=settings.MAIL_FROM,
            MAIL_PORT=settings.MAIL_PORT,
            MAIL_SERVER=settings.MAIL_SERVER,
            MAIL_STARTTLS=settings.MAIL_TLS,
            MAIL_SSL_TLS=False,
            USE_CREDENTIALS=True,
        )
        reset_link = f"mirrorapp://reset-password?token={reset_token}"
        message = MessageSchema(
            subject="Mirror Mirror — Reset your password",
            recipients=[email],
            body=(
                f"You requested a password reset.\n\n"
                f"Tap this link to reset your password (expires in 1 hour):\n{reset_link}\n\n"
                f"If you did not request this, ignore this email and your password will remain unchanged."
            ),
            subtype="plain",
        )
        fm = FastMail(conf)
        await fm.send_message(message)
        return True
    except Exception as e:
        logger.error("Failed to send password reset email to %s: %s", email, e)
        return False
