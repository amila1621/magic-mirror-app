"""
Audit loggers that always reach the container logs (P6-01 finding M2).

The API configures no root logging handler, so an INFO line on a plain
``logging.getLogger(...)`` only reaches Python's last-resort handler, which
drops anything below WARNING: before this module every portal, platform and
server-key audit line was lost. ``audit_logger`` gives each audit logger its
own stdout handler and stops propagation, so a root handler added later
cannot print the lines twice.

The slowapi logger is raised to ERROR here too: its "ratelimit ... exceeded"
WARNING carries the rate-limit key, which is the shopper's IP (or /64) for
IP-keyed widget limits, and events must never hold an IP.
"""

import logging
import sys

_FORMAT = "%(asctime)s %(levelname)s %(name)s %(message)s"


def audit_logger(name: str) -> logging.Logger:
    logger = logging.getLogger(name)
    logger.setLevel(logging.INFO)
    if not any(getattr(h, "_mm_audit", False) for h in logger.handlers):
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(logging.Formatter(_FORMAT))
        handler._mm_audit = True  # type: ignore[attr-defined]
        logger.addHandler(handler)
    logger.propagate = False
    return logger


logging.getLogger("slowapi").setLevel(logging.ERROR)

__all__ = ["audit_logger"]
