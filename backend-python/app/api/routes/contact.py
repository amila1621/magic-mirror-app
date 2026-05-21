"""
Contact form endpoint — receives submissions from magicmirror.live/contact.html,
stores them in the database, and forwards them to contact@magicmirror.live via Zoho SMTP.

Rate-limited to 3 requests/hour per IP to prevent spam.
No authentication required (public endpoint).
"""

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.limiter import limiter
from app.models.contact_message import ContactMessage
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
async def submit_contact(
    request: Request,
    form: ContactFormRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Receive a contact form submission, persist it to the database,
    and email it to the support inbox.
    Returns 200 regardless of honeypot state to avoid revealing anti-spam logic.
    """
    # Silently drop bot submissions (honeypot field was filled)
    if form.honeypot:
        return {"message": "sent"}

    # Persist to database first — email is best-effort
    record = ContactMessage(
        name=form.name,
        email=str(form.email),
        subject=form.subject,
        message=form.message,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    # Email is best-effort — record is already saved if this fails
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
