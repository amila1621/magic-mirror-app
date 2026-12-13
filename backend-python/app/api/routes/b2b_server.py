"""
B2B server-to-server routes (B2B Implementation Plan, section 4.3), mounted at
/api/v1/b2b. Auth: a server key in ``X-Brand-Key``. Routes: /catalog/sync,
/catalog/sync/{sync_id}, /catalog/products, /catalog/size-charts, /usage,
/analytics/summary, /analytics/export.csv.
"""

import json
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Body,
    Depends,
    File,
    Form,
    Query,
    Request,
    Response,
    UploadFile,
)
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit_log import audit_logger as make_audit_logger
from app.core.b2b_errors import B2BError, summarize_validation_errors
from app.core.brand_auth import get_current_brand
from app.core.database import get_db, get_session_factory
from app.core.limiter import brand_key_key, limiter
from app.models.brand import Brand
from app.schemas.b2b import (
    MAX_PRODUCTS_PER_UPSERT,
    AnalyticsSummary,
    AnalyticsSummaryQuery,
    CatalogProductsUpsertRequest,
    CatalogProductsUpsertResponse,
    CatalogSyncOut,
    CatalogSyncRequest,
    CatalogSyncStarted,
    ErrorResponse,
    SizeChartOut,
    SizeChartUploadOut,
    UsageResponse,
)
from app.services import (
    b2b_analytics_service,
    b2b_tagging_service,
    b2b_usage_service,
    catalog_service,
)
from app.services import size_chart_service as charts

router = APIRouter()

audit_logger = make_audit_logger("b2b_server_audit")


def _audit(action: str, brand: Brand, **detail) -> None:
    """One JSON line per server-key mutation: ids and counts only."""
    audit_logger.info(
        json.dumps(
            {
                "ts": datetime.now(timezone.utc).isoformat(),
                "actor": "server_key",
                "action": action,
                "brand_id": brand.id,
                "slug": brand.slug,
                "detail": detail,
            },
            default=str,
        )
    )


PERIOD_PATTERN = r"^\d{4}-(0[1-9]|1[0-2])$"

_ERRORS = {
    401: {"model": ErrorResponse},
    403: {"model": ErrorResponse},
    422: {"model": ErrorResponse},
    429: {"model": ErrorResponse},
    503: {"model": ErrorResponse},
}


@router.get(
    "/usage",
    response_model=UsageResponse,
    responses=_ERRORS,
    summary="Monthly usage against allowances",
)
@limiter.limit("30/minute", key_func=brand_key_key)
async def get_usage(
    request: Request,
    period: Optional[str] = Query(
        None, pattern=PERIOD_PATTERN, description="YYYY-MM (UTC); default current"
    ),
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
) -> UsageResponse:
    return await b2b_usage_service.get_usage(db, brand, period)


def _summary_range(
    from_date: date = Query(
        ..., alias="from", description="YYYY-MM-DD (UTC), inclusive"
    ),
    to_date: date = Query(..., alias="to", description="YYYY-MM-DD (UTC), inclusive"),
) -> AnalyticsSummaryQuery:
    try:
        return AnalyticsSummaryQuery.model_validate({"from": from_date, "to": to_date})
    except ValidationError as exc:
        raise B2BError(
            422, "validation_error", summarize_validation_errors(exc.errors())
        ) from None


@router.get(
    "/analytics/summary",
    response_model=AnalyticsSummary,
    responses=_ERRORS,
    summary="Widget analytics over a date range (at most 92 days)",
)
@limiter.limit("30/minute", key_func=brand_key_key)
async def get_analytics_summary(
    request: Request,
    query: AnalyticsSummaryQuery = Depends(_summary_range),
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
) -> AnalyticsSummary:
    return await b2b_analytics_service.get_summary(
        db, brand, query.from_date, query.to_date
    )


@router.get(
    "/analytics/export.csv",
    responses={**_ERRORS, 200: {"content": {"text/csv": {}}}},
    response_class=Response,
    summary="Daily event counts by type and SKU for one month (CSV)",
)
@limiter.limit("30/minute", key_func=brand_key_key)
async def export_analytics_csv(
    request: Request,
    period: str = Query(..., pattern=PERIOD_PATTERN, description="YYYY-MM (UTC)"),
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
) -> Response:
    rows = await b2b_analytics_service.export_rows(db, brand, period)
    return Response(
        content=b2b_analytics_service.events_csv(rows),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{brand.slug}-{period}-events.csv"',
            "Cache-Control": "no-store",
        },
    )


@router.post(
    "/catalog/sync",
    status_code=202,
    response_model=CatalogSyncStarted,
    responses={**_ERRORS, 409: {"model": ErrorResponse}, 412: {"model": ErrorResponse}},
    summary="Start a catalog sync from the stored feed URL",
)
@limiter.limit("6/hour", key_func=brand_key_key)
async def start_catalog_sync(
    request: Request,
    background: BackgroundTasks,
    body: CatalogSyncRequest = Body(default_factory=CatalogSyncRequest),
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
    session_factory=Depends(get_session_factory),
) -> CatalogSyncStarted:
    """Downloads the brand's stored feed (no URL override) after the 202,
    then AI-tags new and changed products. Poll GET /catalog/sync/{sync_id}
    for the sync result."""
    sync = await catalog_service.start_sync(db, brand, "server_api")
    background.add_task(
        b2b_tagging_service.sync_then_tag, session_factory, brand.id, sync.id
    )
    _audit("b2b_server_catalog_sync", brand, sync_id=sync.id)
    return CatalogSyncStarted(sync_id=sync.id)


@router.get(
    "/catalog/sync/{sync_id}",
    response_model=CatalogSyncOut,
    responses={**_ERRORS, 404: {"model": ErrorResponse}},
    summary="Status and counts of one catalog sync",
)
@limiter.limit("30/minute", key_func=brand_key_key)
async def get_catalog_sync(
    request: Request,
    sync_id: int,
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
) -> CatalogSyncOut:
    sync = await catalog_service.get_sync(db, brand, sync_id)
    return CatalogSyncOut.model_validate(catalog_service.sync_out(sync).model_dump())


def _inline_schema(model) -> Dict[str, Any]:
    """The model's JSON schema with its $defs inlined, for openapi_extra (the
    route reads the raw body, so FastAPI does not register the model)."""
    schema = model.model_json_schema()
    defs = schema.pop("$defs", {})

    def resolve(node: Any) -> Any:
        if isinstance(node, dict):
            ref = node.get("$ref", "")
            if ref.startswith("#/$defs/"):
                return resolve(defs[ref.rsplit("/", 1)[1]])
            return {k: resolve(v) for k, v in node.items()}
        if isinstance(node, list):
            return [resolve(v) for v in node]
        return node

    return resolve(schema)


def _push_rows(body: CatalogProductsUpsertRequest) -> List[Dict[str, Any]]:
    """Import rows for the pushed products. An explicit "tryon_bulky": null
    becomes "auto" (clear the override); an omitted one stays absent (keep
    the stored value)."""
    rows = []
    for product in body.products:
        row = product.model_dump(mode="json", exclude_unset=True)
        if "tryon_bulky" in row and row["tryon_bulky"] is None:
            row["tryon_bulky"] = "auto"
        rows.append(row)
    return rows


@router.post(
    "/catalog/products",
    response_model=CatalogProductsUpsertResponse,
    responses={
        **_ERRORS,
        409: {"model": ErrorResponse},
        413: {"model": ErrorResponse},
    },
    summary="Add or update products (upsert by SKU, at most 500 per call)",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/json": {
                    "schema": _inline_schema(CatalogProductsUpsertRequest)
                }
            },
        }
    },
)
@limiter.limit("10/hour", key_func=brand_key_key)
async def upsert_catalog_products(
    request: Request,
    background: BackgroundTasks,
    payload: Any = Body(..., include_in_schema=False),
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
    session_factory=Depends(get_session_factory),
) -> CatalogProductsUpsertResponse:
    """Upserts the pushed products by SKU, like a catalog import: products
    not in the call are left alone (nothing is marked out of stock; send
    ``in_stock: false`` for that). New and changed products are AI-tagged
    after the response. The body is validated only after the key is checked,
    and its size before each product is, so an oversized call is a 413."""
    products = payload.get("products") if isinstance(payload, dict) else None
    if isinstance(products, list) and len(products) > MAX_PRODUCTS_PER_UPSERT:
        raise B2BError(
            413,
            "too_many_products",
            f"Send at most {MAX_PRODUCTS_PER_UPSERT} products per call",
        )
    try:
        body = CatalogProductsUpsertRequest.model_validate(payload)
    except ValidationError as exc:
        raise B2BError(
            422, "validation_error", summarize_validation_errors(exc.errors())
        ) from None
    skus = [p.sku for p in body.products]
    if len(set(skus)) != len(skus):
        raise B2BError(
            422, "validation_error", "Each sku may appear only once per call"
        )

    sync = await catalog_service.import_products(
        db, brand, _push_rows(body), "json", with_tags=False, trigger="server_api"
    )
    counts = dict(sync.counts or {})
    if counts.get("tag_pending"):
        background.add_task(
            b2b_tagging_service.tag_in_background, session_factory, brand.id
        )
    _audit(
        "b2b_server_catalog_products",
        brand,
        sync_id=sync.id,
        products=len(skus),
        counts=counts,
    )
    return CatalogProductsUpsertResponse(
        sync_id=sync.id,
        added=counts.get("added", 0),
        updated=counts.get("updated", 0),
        unchanged=counts.get("unchanged", 0),
        tag_pending=counts.get("tag_pending", 0),
        skipped=counts.get("skipped", 0),
    )


# --- Size charts (size advice plan, S1-03) ------------------------------------


@router.get(
    "/catalog/size-charts",
    response_model=List[SizeChartOut],
    responses=_ERRORS,
    summary="The brand's size charts with their tables",
)
@limiter.limit("60/minute", key_func=brand_key_key)
async def list_size_charts(
    request: Request,
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
) -> List[SizeChartOut]:
    return [
        SizeChartOut.model_validate(charts.chart_out(c))
        for c in await charts.list_charts(db, brand)
    ]


@router.post(
    "/catalog/size-charts",
    status_code=201,
    response_model=SizeChartUploadOut,
    responses={
        **_ERRORS,
        409: {"model": ErrorResponse},
        413: {"model": ErrorResponse},
        415: {"model": ErrorResponse},
    },
    summary="Upload a size chart: CSV in the template, or an image or PDF to read",
)
@limiter.limit("60/hour", key_func=brand_key_key)
async def upload_size_chart(
    request: Request,
    file: UploadFile = File(
        ..., description="CSV (256 KB), or JPEG, PNG, WebP or PDF (5 MB)"
    ),
    name: str = Form(..., max_length=100),
    category: str = Form(..., max_length=32),
    audience: Optional[str] = Form(None, max_length=32),
    size_system: Optional[str] = Form(None, max_length=8),
    kind: str = Form("body", max_length=8),
    replace: bool = Form(False),
    brand: Brand = Depends(get_current_brand("server")),
    db: AsyncSession = Depends(get_db),
) -> SizeChartUploadOut:
    """Saved ``pending``: a person approves it in the portal before size
    advice uses it. The format is read from the file, not its name. An
    existing name is a 409 unless ``replace`` is true."""
    meta = charts.chart_meta(
        name=name,
        category=category,
        audience=audience,
        size_system=size_system,
        kind=kind,
    )
    data = await file.read(charts.MAX_CHART_UPLOAD_BYTES + 1)
    await file.close()
    chart, changed, dropped, fmt = await charts.upload_chart(
        db, brand, data, meta, replace=replace
    )
    _audit(
        "b2b_server_size_chart_upload",
        brand,
        chart_id=chart.id,
        format=fmt,
        changed=changed,
        dropped_cells=dropped,
    )
    return SizeChartUploadOut.model_validate(
        charts.chart_out(chart, changed=changed, dropped_cells=dropped)
    )
