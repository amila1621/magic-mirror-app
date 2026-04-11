"""
Admin API Pydantic schemas — separate from main app schemas.
"""

from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from datetime import datetime


class AdminUserRow(BaseModel):
    """Compact user row for the list view."""
    id: int
    name: str
    email: str
    is_premium: bool
    subscription_tier: str          # free / monthly / annual
    subscription_status: str
    outfit_count: int               # computed via COUNT join
    created_at: datetime
    is_active: bool

    model_config = ConfigDict(from_attributes=True)


class AdminUserDetail(AdminUserRow):
    """Full user detail — extends list row with extra fields."""
    role: str
    updated_at: Optional[datetime] = None
    premium_expires_at: Optional[datetime] = None
    provider: Optional[str] = None
    country: Optional[str] = None
    city: Optional[str] = None
    last_outfit_at: Optional[datetime] = None


class AdminUserListResponse(BaseModel):
    users: List[AdminUserRow]
    total: int
    page: int
    page_size: int
    total_pages: int


class AdminTierUpdate(BaseModel):
    """Request body for PATCH /users/{id}/tier."""
    is_premium: bool
    subscription_tier: str          # free / monthly / annual
    subscription_status: str        # none / active / cancelled / expired


class AdminStatsResponse(BaseModel):
    total_users: int
    free_users: int
    premium_users: int
    active_users: int
    inactive_users: int
    signups_today: int
    signups_this_week: int
    total_outfits: int
