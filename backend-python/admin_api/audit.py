"""
Audit log — writes one JSON line per admin action to /app/logs/admin_audit.log.
Format: {"ts": "ISO8601", "action": str, "target_user_id": int|null, "detail": dict}
"""

import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

LOG_PATH = Path(os.environ.get("ADMIN_AUDIT_LOG", "/app/logs/admin_audit.log"))
LOG_PATH.parent.mkdir(parents=True, exist_ok=True)

_file_handler = logging.FileHandler(LOG_PATH)
_file_handler.setFormatter(logging.Formatter("%(message)s"))

audit_logger = logging.getLogger("admin_audit")
audit_logger.setLevel(logging.INFO)
audit_logger.addHandler(_file_handler)
audit_logger.propagate = False  # Don't leak to root logger


def log_action(
    action: str,
    target_user_id: Optional[int] = None,
    detail: Optional[dict] = None,
) -> None:
    """Write one structured audit log line."""
    record = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "action": action,
        "target_user_id": target_user_id,
        "detail": detail or {},
    }
    audit_logger.info(json.dumps(record))
