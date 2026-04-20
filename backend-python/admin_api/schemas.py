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
    analysis_count: int             # completed rows in feature_usage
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


class AdminUserAnalysesResponse(BaseModel):
    quick_score: int
    detailed_analysis: int
    style_search: int
    virtual_tryon: int
    chat: int
    total_completed: int
    total_failed: int
    total_tokens_used: int
    total_cost_usd: float


class AdminStatsResponse(BaseModel):
    # Users
    total_users: int
    free_users: int
    premium_users: int
    active_users: int        # account is_active=True (not deactivated)
    inactive_users: int
    signups_today: int
    signups_this_week: int
    users_active_7d: int     # users with at least one completed analysis in last 7 days

    # Outfits
    total_outfits: int                # all rows in outfits table
    total_outfits_analyzed: int       # ai_processing_status = 'completed'
    outfits_analyzed_today: int
    outfits_analyzed_this_week: int

    # Analysis breakdown by feature type (completed only)
    analyses_quick_score: int
    analyses_detailed: int
    analyses_style_search: int
    analyses_virtual_tryon: int
    analyses_chat: int

    # Cost & tokens (all time, completed only)
    total_api_cost_usd: float
    total_tokens_used: int
