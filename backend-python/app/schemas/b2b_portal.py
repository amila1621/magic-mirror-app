"""
Brand portal request and response models
(docs/B2B Implementation Plan.md section 11.4).

Inputs forbid unknown fields (RequestModel). ``PortalBrandPatch`` carries only
the fields brand staff may change (decision PD3); every other brand field is
admin-only, so sending one is a 422.
"""

from datetime import datetime
from typing import List, Literal, Optional

from pydantic import ConfigDict, EmailStr, Field, field_validator, model_validator

from app.schemas.b2b import (
    AdminBrandOut,
    BrandingIn,
    FeedFormat,
    Hostname,
    HttpsUrlStr,
    HttpUrlStr,
    Language,
    Origin,
    RequestModel,
    ResponseModel,
    _BrandLanguages,
)

PortalRole = Literal["owner", "admin", "viewer"]
UserStatus = Literal["invited", "active", "disabled"]

PASSWORD_MIN_CHARS = 12
PASSWORD_MAX_BYTES = 72  # bcrypt's limit; enforced, never silently truncated
LinkToken = str  # length checked in the service; a bad token is link_invalid


def _check_password(value: str) -> str:
    if len(value) < PASSWORD_MIN_CHARS:
        raise ValueError(f"must be at least {PASSWORD_MIN_CHARS} characters")
    if len(value.encode("utf-8")) > PASSWORD_MAX_BYTES:
        raise ValueError(f"must be at most {PASSWORD_MAX_BYTES} bytes")
    return value


# Passwords are taken exactly as typed: these models turn off the trimming
# RequestModel does for every other string.
_NO_TRIM = ConfigDict(extra="forbid", str_strip_whitespace=False)


class _NewPassword(RequestModel):
    model_config = _NO_TRIM

    password: str = Field(min_length=1, max_length=256, repr=False)

    @field_validator("password", mode="after")
    @classmethod
    def _password_rules(cls, value: str) -> str:
        return _check_password(value)


# --- Auth ---------------------------------------------------------------------


class PortalLogin(RequestModel):
    model_config = _NO_TRIM

    email: EmailStr
    password: str = Field(min_length=1, max_length=256, repr=False)


class PortalRefresh(RequestModel):
    refresh_token: str = Field(min_length=16, max_length=4096, repr=False)


class PortalForgotPassword(RequestModel):
    email: EmailStr


class PortalResetPassword(_NewPassword):
    token: LinkToken = Field(min_length=1, max_length=128, repr=False)


class PortalAcceptInvite(_NewPassword):
    token: LinkToken = Field(min_length=1, max_length=128, repr=False)
    name: Optional[str] = Field(None, min_length=1, max_length=200)


class PortalChangePassword(RequestModel):
    model_config = _NO_TRIM

    current_password: str = Field(min_length=1, max_length=256, repr=False)
    new_password: str = Field(min_length=1, max_length=256, repr=False)

    @field_validator("new_password", mode="after")
    @classmethod
    def _password_rules(cls, value: str) -> str:
        return _check_password(value)


class PortalTokens(ResponseModel):
    access_token: str = Field(repr=False)
    refresh_token: str = Field(repr=False)
    token_type: Literal["bearer"] = "bearer"
    expires_in: int


# --- Me and brand -------------------------------------------------------------


class PortalBrandSummary(ResponseModel):
    slug: str
    name: str
    status: str
    plan: str


class PortalUserOut(ResponseModel):
    id: int
    email: str
    name: Optional[str] = None
    role: PortalRole
    status: UserStatus
    last_login_at: Optional[datetime] = None
    created_at: datetime


class PortalMe(ResponseModel):
    user: PortalUserOut
    brand: PortalBrandSummary


class PortalBrandOut(AdminBrandOut):
    """Same view as admin: feed_url is masked to feed_configured/feed_host."""


class PortalBrandPatch(_BrandLanguages):
    """PATCH /portal/brand: only fields present are applied. Fields outside
    this model (status, plan, allowances, enabled_features, consent_version,
    min_age, slug) are admin-only and refused with 422."""

    name: Optional[str] = Field(None, min_length=1, max_length=200)
    tone_prompt: Optional[str] = Field(None, max_length=4000)
    branding: Optional[BrandingIn] = None
    default_language: Optional[Language] = None
    languages: Optional[List[Language]] = Field(None, min_length=1)
    allowed_origins: Optional[List[Origin]] = Field(None, max_length=20)
    image_hosts: Optional[List[Hostname]] = Field(None, max_length=20)
    privacy_url: Optional[HttpsUrlStr] = None
    feed_url: Optional[HttpUrlStr] = None  # write-only; never echoed back
    feed_format: Optional[FeedFormat] = None

    @model_validator(mode="after")
    def _default_in_languages(self) -> "PortalBrandPatch":
        if self.default_language and self.languages:
            if self.default_language not in self.languages:
                raise ValueError("default_language must be one of languages")
        return self


# --- Staff --------------------------------------------------------------------


class PortalUserInvite(RequestModel):
    email: EmailStr
    role: PortalRole = "viewer"
    name: Optional[str] = Field(None, min_length=1, max_length=200)


class PortalUserPatch(RequestModel):
    role: Optional[PortalRole] = None
    # Only active <-> disabled; an invited user is activated by the invite.
    status: Optional[Literal["active", "disabled"]] = None
    name: Optional[str] = Field(None, min_length=1, max_length=200)


class PortalInviteResult(ResponseModel):
    """201 from an invite. ``invite_url`` is set only when no email could be
    sent (SMTP not configured or failed): it is then the one place the link
    appears, and must be passed to the person out of band."""

    user: PortalUserOut
    email_sent: bool
    invite_url: Optional[str] = Field(None, repr=False)
