"""
Platform admin audit lines (docs/B2B Implementation Plan.md section 12).

One JSON line per platform mutation on the ``b2b_platform_audit`` logger
(container logs). Lines carry the acting admin id, the action, ids, slugs and
changed field names only: never a value, a password, a code, a token, a link,
an email or the feed URL.
"""

import json
from datetime import datetime, timezone
from typing import Any, Optional

from app.core.audit_log import audit_logger as make_audit_logger

audit_logger = make_audit_logger("b2b_platform_audit")


def platform_audit(action: str, admin_id: Optional[int], **detail: Any) -> None:
    record = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "actor": "platform",
        "action": action,
        "admin_id": admin_id,
        "detail": detail,
    }
    audit_logger.info(json.dumps(record, default=str))
