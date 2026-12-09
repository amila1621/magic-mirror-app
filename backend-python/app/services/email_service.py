"""
Email service — sends transactional emails via Zoho Mail SMTP (fastapi-mail).

Templates live in app/templates/email/ as individual Jinja2 HTML files.
To redesign an email, edit the corresponding .html file — no changes needed here.

All functions return True on success, False on failure (never raise).
Silently skips if MAIL_USERNAME is not configured (dev/test environments).
"""

import json
import logging
from pathlib import Path
from typing import Any, Dict, List

from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.core.config import get_settings

settings = get_settings()
logger = logging.getLogger(__name__)

# Jinja2 environment pointed at the email templates directory
_TEMPLATES_DIR = Path(__file__).parent.parent / "templates" / "email"
_jinja = Environment(
    loader=FileSystemLoader(str(_TEMPLATES_DIR)),
    autoescape=select_autoescape(["html"]),
)


def _render(template_name: str, **kwargs: Any) -> str:
    """Render a Jinja2 email template and return HTML string."""
    return _jinja.get_template(template_name).render(**kwargs)


def _configured() -> bool:
    return bool(settings.MAIL_USERNAME and settings.MAIL_SERVER)


def _conf():
    from fastapi_mail import ConnectionConfig
    return ConnectionConfig(
        MAIL_USERNAME=settings.MAIL_USERNAME,
        MAIL_PASSWORD=settings.MAIL_PASSWORD,
        MAIL_FROM=settings.MAIL_FROM,
        MAIL_PORT=settings.MAIL_PORT,
        MAIL_SERVER=settings.MAIL_SERVER,
        MAIL_STARTTLS=settings.MAIL_TLS,
        MAIL_SSL_TLS=False,
        USE_CREDENTIALS=True,
    )


async def _send(subject: str, recipients: List[str], html: str) -> bool:
    """Low-level send helper — shared by all public functions."""
    from fastapi_mail import FastMail, MessageSchema
    message = MessageSchema(
        subject=subject,
        recipients=recipients,
        body=html,
        subtype="html",
    )
    await FastMail(_conf()).send_message(message)


async def send_verification_email(email: str, code: str) -> bool:
    """Send 6-digit email verification code."""
    if not _configured():
        logger.warning("Email not configured — skipping verification email to %s", email)
        return False
    try:
        html = _render("verification.html", subject="Verify your email", code=code)
        await _send("Mirror Mirror — Verify your email", [email], html)
        logger.info("Verification email sent to %s", email)
        return True
    except Exception as e:
        logger.error("Failed to send verification email to %s: %s", email, e)
        return False


async def send_password_reset_email(email: str, reset_token: str) -> bool:
    """Send password reset deep-link."""
    if not _configured():
        logger.warning("Email not configured — skipping password reset email to %s", email)
        return False
    try:
        reset_link = f"https://api.magicmirror.live/reset-password?token={reset_token}"
        html = _render("password_reset.html", subject="Reset your password", reset_link=reset_link)
        await _send("Mirror Mirror — Reset your password", [email], html)
        logger.info("Password reset email sent to %s", email)
        return True
    except Exception as e:
        logger.error("Failed to send password reset email to %s: %s", email, e)
        return False


async def send_welcome_email(email: str, name: str) -> bool:
    """Send welcome email after registration."""
    if not _configured():
        logger.warning("Email not configured — skipping welcome email to %s", email)
        return False
    try:
        html = _render("welcome.html", subject="Welcome to Mirror Mirror", name=name or "there")
        await _send("Welcome to Mirror Mirror ✨", [email], html)
        logger.info("Welcome email sent to %s", email)
        return True
    except Exception as e:
        logger.error("Failed to send welcome email to %s: %s", email, e)
        return False


async def send_activation_reminder_email(email: str, name: str) -> bool:
    """Send day-3 re-engagement email to users who registered but never analysed an outfit."""
    if not _configured():
        logger.warning("Email not configured — skipping activation reminder to %s", email)
        return False
    try:
        html = _render(
            "activation_reminder.html",
            subject="Your Mirror is waiting",
            name=name or "there",
            app_link="https://magicmirror.live",
        )
        await _send("Your Mirror Mirror is waiting ✨", [email], html)
        logger.info("Activation reminder sent to %s", email)
        return True
    except Exception as e:
        logger.error("Failed to send activation reminder to %s: %s", email, e)
        return False


async def send_premium_upgrade_email(email: str, plan_name: str) -> bool:
    """Send premium upgrade confirmation."""
    if not _configured():
        logger.warning("Email not configured — skipping premium upgrade email to %s", email)
        return False
    try:
        html = _render("premium_upgrade.html", subject="Welcome to Premium", plan_name=plan_name)
        await _send("Welcome to Mirror Mirror Premium 🌟", [email], html)
        logger.info("Premium upgrade email sent to %s (%s)", email, plan_name)
        return True
    except Exception as e:
        logger.error("Failed to send premium upgrade email to %s: %s", email, e)
        return False


async def send_analysis_complete_email(
    email: str,
    outfit_id: int,
    overall_rating: float,
    style_category: str,
) -> bool:
    """Send notification when a background outfit analysis is complete."""
    if not _configured():
        return False
    try:
        html = _render(
            "analysis_complete.html",
            subject="Your analysis is ready",
            outfit_id=outfit_id,
            overall_rating=overall_rating,
            style_category=style_category,
        )
        await _send("Your Mirror Mirror analysis is ready", [email], html)
        logger.info("Analysis complete email sent to %s (outfit %s)", email, outfit_id)
        return True
    except Exception as e:
        logger.error("Failed to send analysis complete email to %s: %s", email, e)
        return False


async def send_weekly_insights_email(
    email: str,
    total_outfits: int,
    top_colors: List[str],
    recommendations: List[str],
) -> bool:
    """Send weekly style insights digest."""
    if not _configured():
        return False
    try:
        html = _render(
            "weekly_insights.html",
            subject="Your weekly style recap",
            total_outfits=total_outfits,
            top_colors=top_colors,
            recommendations=recommendations,
        )
        await _send("Your weekly Mirror Mirror style insights", [email], html)
        logger.info("Weekly insights email sent to %s", email)
        return True
    except Exception as e:
        logger.error("Failed to send weekly insights email to %s: %s", email, e)
        return False


async def _send_with_attachment(
    subject: str,
    recipients: List[str],
    html: str,
    attachment_bytes: bytes,
    attachment_filename: str,
    attachment_content_type: str,
) -> None:
    """Low-level send helper that attaches a single file."""
    import tempfile
    import os
    from fastapi_mail import FastMail, MessageSchema

    # fastapi_mail requires a file path, not raw bytes
    with tempfile.NamedTemporaryFile(delete=False, suffix=os.path.splitext(attachment_filename)[1]) as tmp:
        tmp.write(attachment_bytes)
        tmp_path = tmp.name

    try:
        message = MessageSchema(
            subject=subject,
            recipients=recipients,
            body=html,
            subtype="html",
            attachments=[tmp_path],
        )
        await FastMail(_conf()).send_message(message)
    finally:
        os.unlink(tmp_path)


async def send_contact_form_email(
    name: str,
    sender_email: str,
    subject: str,
    message: str,
) -> bool:
    """Forward a contact form submission to the support inbox with reply-to set to the sender."""
    if not _configured():
        logger.warning("Email not configured — skipping contact form email from %s", sender_email)
        return False
    try:
        import html as html_module
        from fastapi_mail import FastMail, MessageSchema

        safe_name    = html_module.escape(name)
        safe_subject = html_module.escape(subject)
        safe_message = html_module.escape(message).replace("\n", "<br>")
        safe_email   = html_module.escape(sender_email)

        html_body = f"""
        <div style="font-family: -apple-system, sans-serif; max-width: 600px; margin: 0 auto; color: #1A1A2E;">
          <div style="background: linear-gradient(135deg, #FF8370, #C64B8C); padding: 24px 32px; border-radius: 12px 12px 0 0;">
            <h2 style="color: white; margin: 0; font-size: 20px;">New Contact Form Message</h2>
            <p style="color: rgba(255,255,255,0.8); margin: 4px 0 0; font-size: 14px;">via magicmirror.live/contact</p>
          </div>
          <div style="border: 1px solid #eee; border-top: none; border-radius: 0 0 12px 12px; padding: 24px 32px;">
            <table style="width:100%; border-collapse:collapse; margin-bottom:20px;">
              <tr>
                <td style="padding:8px 12px 8px 0; font-weight:600; color:#666; font-size:13px; white-space:nowrap;">From</td>
                <td style="padding:8px 0;">{safe_name} &lt;{safe_email}&gt;</td>
              </tr>
              <tr>
                <td style="padding:8px 12px 8px 0; font-weight:600; color:#666; font-size:13px; white-space:nowrap;">Subject</td>
                <td style="padding:8px 0;">{safe_subject}</td>
              </tr>
            </table>
            <hr style="border:none; border-top:1px solid #eee; margin:0 0 20px;">
            <div style="background:#f9f9fb; border-radius:8px; padding:20px; line-height:1.7; font-size:15px;">
              {safe_message}
            </div>
            <p style="color:#aaa; font-size:12px; margin-top:24px; margin-bottom:0;">
              Reply directly to this email to respond to {safe_name}.
            </p>
          </div>
        </div>
        """

        msg = MessageSchema(
            subject=f"[Magic Mirror] {subject} — from {name}",
            recipients=["contact@magicmirror.live"],
            body=html_body,
            subtype="html",
            reply_to=[sender_email],
        )
        await FastMail(_conf()).send_message(msg)
        logger.info("Contact form email sent from %s (%s)", sender_email, subject)
        return True
    except Exception as e:
        logger.error("Failed to send contact form email from %s: %s", sender_email, e)
        return False


async def send_data_export_email(email: str, name: str, export_data: dict) -> bool:
    """Send GDPR data export as JSON attachment."""
    if not _configured():
        logger.warning("Email not configured — skipping data export email to %s", email)
        return False
    try:
        display_name = name or "there"
        html = (
            f"<p>Hi {display_name},</p>"
            "<p>Your Mirror Mirror data export is attached to this email as a JSON file.</p>"
            "<p>The export contains all personal data associated with your account, including your profile, "
            "style preferences, outfits, wardrobe items, outfit combinations, feedback, and feature quota information.</p>"
            "<p>If you have any questions about your data, please contact our support team.</p>"
            "<p>— The Mirror Mirror Team</p>"
        )
        attachment_bytes = json.dumps(export_data, indent=2, ensure_ascii=False).encode("utf-8")
        await _send_with_attachment(
            subject="Mirror Mirror — Your Data Export",
            recipients=[email],
            html=html,
            attachment_bytes=attachment_bytes,
            attachment_filename="magic_mirror_data_export.json",
            attachment_content_type="application/json",
        )
        logger.info("Data export email sent to %s", email)
        return True
    except Exception as e:
        logger.error("Failed to send data export email to %s: %s", email, e)
        return False


# --- B2B brand portal ---------------------------------------------------------
# The link carries a single-use token, so neither the link nor the exception
# message (which could echo the message) is ever logged; only the error type.


async def _send_portal_link(
    template: str, subject: str, email: str, link_name: str, link: str, **context: Any
) -> bool:
    if not _configured():
        logger.warning("Email not configured; portal email not sent (%s)", template)
        return False
    try:
        html = _render(template, subject=subject, **{link_name: link}, **context)
        await _send(subject, [email], html)
        return True
    except Exception as e:
        logger.error("Failed to send portal email (%s): %s", template, type(e).__name__)
        return False


async def send_brand_portal_invite_email(email: str, brand_name: str, invite_link: str) -> bool:
    """Invite a brand staff member to the portal (link valid 7 days, single use)."""
    return await _send_portal_link(
        "brand_portal_invite.html",
        # One line, whatever is stored: names saved before input cleaning
        # could hold line breaks, and the subject is a mail header.
        f"Magic Mirror — You're invited to the {' '.join(str(brand_name).split())} brand portal",
        email,
        "invite_link",
        invite_link,
        brand_name=brand_name,
    )


async def send_brand_portal_reset_email(email: str, reset_link: str) -> bool:
    """Brand portal password reset (link valid 1 hour, single use)."""
    return await _send_portal_link(
        "brand_portal_reset.html",
        "Magic Mirror — Reset your brand portal password",
        email,
        "reset_link",
        reset_link,
    )
