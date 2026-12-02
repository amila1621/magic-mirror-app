"""
Platform admin request and response models (docs/B2B Implementation Plan.md
section 12). Brand create / update reuse AdminBrandCreate / AdminBrandPatch, and
brand users reuse the portal user models, so the rules stay in one place.
"""

from datetime import datetime
from typing import List, Literal, Optional

from pydantic import ConfigDict, EmailStr, Field, field_validator

from app.schemas.b2b import AdminBrandOut, RequestModel, ResponseModel, UsageResponse
from app.schemas.b2b_portal import PASSWORD_MAX_BYTES, PASSWORD_MIN_CHARS

_NO_TRIM = ConfigDict(extra="forbid", str_strip_whitespace=False)
Code = str  # six digits; checked by the service so every failure looks the same


class PlatformLogin(RequestModel):
    model_config = _NO_TRIM

    email: EmailStr
    password: str = Field(min_length=1, max_length=256, repr=False)
    code: Code = Field(min_length=1, max_length=12, repr=False)


class PlatformRefresh(RequestModel):
    refresh_token: str = Field(min_length=16, max_length=4096, repr=False)


class PlatformSetupStart(RequestModel):
    token: str = Field(min_length=1, max_length=128, repr=False)


class PlatformSetupComplete(RequestModel):
    model_config = _NO_TRIM

    token: str = Field(min_length=1, max_length=128, repr=False)
    password: str = Field(min_length=1, max_length=256, repr=False)
    code: Code = Field(min_length=1, max_length=12, repr=False)

    @field_validator("password", mode="after")
    @classmethod
    def _password_rules(cls, value: str) -> str:
        if len(value) < PASSWORD_MIN_CHARS:
            raise ValueError(f"must be at least {PASSWORD_MIN_CHARS} characters")
        if len(value.encode("utf-8")) > PASSWORD_MAX_BYTES:
            raise ValueError(f"must be at most {PASSWORD_MAX_BYTES} bytes")
        return value


class PlatformSetupInfo(ResponseModel):
    """The authenticator enrolment for a setup link. Shown on the setup page
    only; repeated calls with the same link return the same secret."""

    email: str
    secret: str = Field(repr=False)
    otpauth_uri: str = Field(repr=False)
    qr_svg: str = Field(repr=False)  # data:image/svg+xml;base64,...


class PlatformTokens(ResponseModel):
    access_token: str = Field(repr=False)
    refresh_token: str = Field(repr=False)
    token_type: Literal["bearer"] = "bearer"
    expires_in: int


class PlatformAdminOut(ResponseModel):
    id: int
    email: str
    name: Optional[str] = None
    status: Literal["invited", "active", "disabled"]
    last_login_at: Optional[datetime] = None
    created_at: datetime


class PlatformAdminInvite(RequestModel):
    email: EmailStr
    name: Optional[str] = Field(None, min_length=1, max_length=200)


class PlatformAdminPatch(RequestModel):
    status: Literal["active", "disabled"]


class PlatformSetupLink(ResponseModel):
    """Returned once, to the admin who created or reset the account. Pass it
    to the person over a private channel; it is a credential."""

    admin: PlatformAdminOut
    setup_url: str = Field(repr=False)


class PlatformBrandRow(ResponseModel):
    """One row of the shops overview."""

    slug: str
    name: str
    status: str
    plan: str
    enabled_features: dict
    users: int
    products: int
    usage: UsageResponse
    created_at: datetime


class PlatformBrandDetail(ResponseModel):
    brand: AdminBrandOut
    usage: UsageResponse


class PlatformOverview(ResponseModel):
    period: str
    brands: List[PlatformBrandRow]
