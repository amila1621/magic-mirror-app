"""
IP allowlist middleware for the admin API.
Only IPs listed in ADMIN_ALLOWED_IPS (comma-separated) can reach any endpoint.
Defaults to 127.0.0.1 only (SSH tunnel use-case).
"""

import os
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

_raw = os.environ.get("ADMIN_ALLOWED_IPS", "127.0.0.1")
ALLOWED_IPS: set = {ip.strip() for ip in _raw.split(",") if ip.strip()}


class IPAllowlistMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        client_ip = request.client.host if request.client else "unknown"
        if client_ip not in ALLOWED_IPS:
            return JSONResponse(
                status_code=403,
                content={"detail": f"IP {client_ip} is not allowed"},
            )
        return await call_next(request)
