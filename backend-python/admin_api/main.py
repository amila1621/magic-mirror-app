"""
Mirror Mirror Admin API
Runs as a separate Docker service, bound ONLY to 127.0.0.1:8001.
Never exposed publicly — accessed exclusively through SSH tunnel.
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# Re-use existing DB infrastructure — no duplication
from app.core.database import engine, create_db_and_tables
from admin_api.routes import users, stats, brands, b2b_cron
from app.core.b2b_errors import install_b2b_error_handlers

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("admin_api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Admin API starting — bound to 127.0.0.1:8001 (loopback only)")
    await create_db_and_tables()
    yield
    await engine.dispose()
    logger.info("Admin API shut down")


app = FastAPI(
    title="Mirror Mirror Admin API",
    description="Internal admin interface — not publicly accessible. SSH tunnel required.",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# B2B error envelope for /admin/ routes; /users and /stats keep their format.
# Installed before CORSMiddleware is added so its InternalErrorMiddleware sits
# innermost and a 500 under /admin/ still gets CORS headers.
install_b2b_error_handlers(app, path_prefix="/admin/")

# Security is provided by two layers:
# 1. Docker port binding: 127.0.0.1:8001:8001 — only host loopback can reach the container
# 2. X-Admin-Key header: require_admin_key dependency on every endpoint
#
# CORS: only allow localhost origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:8002", "http://127.0.0.1:8002"],
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["X-Admin-Key", "Content-Type"],
)

app.include_router(stats.router, tags=["Stats"])
app.include_router(users.router, tags=["Users"])
app.include_router(brands.router, tags=["B2B Brands"])
app.include_router(b2b_cron.router, tags=["B2B Cron"])


@app.get("/health", tags=["Health"])
async def health():
    return {"status": "ok", "service": "mirror_mirror_admin_api"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "admin_api.main:app",
        host="0.0.0.0",     # Docker forwards from host's 127.0.0.1:8001 — compose locks down exposure
        port=8001,
        log_level="info",
    )
