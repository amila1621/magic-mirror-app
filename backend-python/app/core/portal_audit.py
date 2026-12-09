"""
Brand portal audit lines (docs/B2B Implementation Plan.md section 11.6).

One JSON line per portal mutation on the ``b2b_portal_audit`` logger, which
propagates to the API's normal log output (container logs). It is separate
from admin_api's file-based audit log because the api container does not
mount that file.

Lines carry ids, the brand slug, key prefixes, SKUs, counts and changed
field names only: never a value, a key, a token, a password, an email or
the feed URL.
"""

import json
from datetime import datetime, timezone
from typing import Any

from app.core.audit_log import audit_logger as make_audit_logger
from app.models.brand import Brand
from app.models.brand_user import BrandUser

audit_logger = make_audit_logger("b2b_portal_audit")


def portal_audit(action: str, brand: Brand, actor: BrandUser, **detail: Any) -> None:
    record = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "actor": "portal",
        "action": action,
        "brand_id": brand.id,
        "slug": brand.slug,
        "user_id": actor.id,
        "detail": detail,
    }
    audit_logger.info(json.dumps(record, default=str))
