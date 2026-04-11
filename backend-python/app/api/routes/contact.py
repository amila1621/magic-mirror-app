"""
Contact form endpoint — receives submissions from magicmirror.live/contact.html
and forwards them to contact@magicmirror.live via Zoho SMTP.

Rate-limited to 3 requests/hour per IP to prevent spam.
No authentication required (public endpoint).
"""

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field

from app.core.limiter import limiter
from app.services.email_service import send_contact_form_email

router = APIRouter()


class ContactFormRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, strip_whitespace=True)
    email: EmailStr
    subject: str = Field(default="General Inquiry", max_length=200, strip_whitespace=True)
    message: str = Field(..., min_length=20, max_length=5000, strip_whitespace=True)
    honeypot: str = Field(default="")  # must be empty — bots fill hidden fields


@router.post("/")
@limiter.limit("3/hour")
async def submit_contact(request: Request, form: ContactFormRequest):
    """
    Receive a contact form submission and email it to the support inbox.
    Returns 200 regardless of honeypot state to avoid revealing anti-spam logic.
    """
    # Silently drop bot submissions (honeypot field was filled)
    if form.honeypot:
        return {"message": "sent"}

    sent = await send_contact_form_email(
        name=form.name,
        sender_email=str(form.email),
        subject=form.subject,
        message=form.message,
    )

    if not sent:
        raise HTTPException(
            status_code=503,
            detail="Unable to send your message right now. Please email us directly at contact@magicmirror.live",
        )

    return {"message": "sent"}
