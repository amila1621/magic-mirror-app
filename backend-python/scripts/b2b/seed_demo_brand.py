#!/usr/bin/env python3
"""
Seed the neutral B2B demo brand (B2B Implementation Plan, task P2-07).

Talks to the admin API over HTTP (default http://127.0.0.1:8001, reached
through the SSH tunnel in production-like setups) and:

1. creates brand ``demo-brand`` ("Demo Brand", allowed origin
   http://localhost:5173, complete_look on), or reuses it if it exists;
2. makes sure the brand has one active widget key and one active server key
   (a key is reused only if its full value is already in the private keys
   file and its prefix is still active; otherwise a new one is created);
3. imports the product file with ``with_tags=true`` (upsert by SKU, so
   re-running is safe).

Output is limited to the slug, the key prefixes and the import counts. Full
keys go only to ``seed_data/b2b/private/demo-brand.keys.json`` (directory
0700, file 0600; the directory is gitignored).

The admin key is read from the environment variable ADMIN_SECRET_KEY (the
same variable admin_api checks), never from the command line. It is sent as a
header, so ``--api`` must be https:// or http:// on a loopback host (the SSH
tunnel); any other plain-http URL is refused before a request is made.

``--dry-run`` validates the product file locally with the same normalisers
the import uses (app.b2b.vocabulary through catalog_service) and makes no
HTTP calls. Any tag value that would be dropped or rewritten is a failure.

Usage (from backend-python/):
    python scripts/b2b/seed_demo_brand.py --dry-run
    ADMIN_SECRET_KEY=... python scripts/b2b/seed_demo_brand.py
"""

import argparse
import ipaddress
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlsplit

BACKEND_ROOT = Path(__file__).resolve().parents[2]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from pydantic import ValidationError  # noqa: E402

from app.b2b.vocabulary import SUB_TYPE_CATEGORY  # noqa: E402
from app.schemas.b2b import AdminCatalogImportRow  # noqa: E402
from app.services import catalog_service  # noqa: E402

SLUG = "demo-brand"
BRAND_NAME = "Demo Brand"
ALLOWED_ORIGIN = os.environ.get("SEED_ALLOWED_ORIGIN", "http://localhost:5173")
ADMIN_KEY_ENV = "ADMIN_SECRET_KEY"
IMAGE_BASE_TOKEN = "{IMAGE_BASE}"
KEY_KINDS = ("widget", "server")

DEFAULT_API = "http://127.0.0.1:8001"
DEFAULT_IMAGE_BASE = "http://localhost:5173/demo-products/"
DEFAULT_PRODUCTS = BACKEND_ROOT / "seed_data" / "b2b" / "demo_brand_products.json"
PRIVATE_DIR = BACKEND_ROOT / "seed_data" / "b2b" / "private"
KEYS_FILE = PRIVATE_DIR / f"{SLUG}.keys.json"

_PRODUCT_FIELDS = set(AdminCatalogImportRow.model_fields)
_TAG_FIELDS = set(catalog_service.TAG_FIELDS) | {"material"}
# Sizes are validated apart from the product fields, as the import does.
_SIZE_FIELD = "sizes"
_LIST_FIELDS = {"colour_families", "seasons", "occasions", "style_tags"}


class SeedError(Exception):
    """A failure whose message is safe to print (no keys, no bodies)."""


# --- Product file ---------------------------------------------------------------


def load_products(path: Path, image_base: str) -> Tuple[bytes, List[Any]]:
    """Read the file, substitute the image base, and parse it the way the
    import endpoint does. Returns the bytes to upload and the parsed rows."""
    if not image_base.endswith("/"):
        image_base += "/"
    if not (image_base.startswith("https://") or _is_loopback_http(image_base)):
        raise SeedError(
            "--image-base must be an https:// URL (http:// only on localhost)"
        )
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise SeedError(f"cannot read {path}: {exc.strerror}") from None
    data = text.replace(IMAGE_BASE_TOKEN, image_base).encode("utf-8")
    try:
        rows = catalog_service.parse_import_file(data, "json")
    except Exception as exc:  # B2BError carries a safe message
        raise SeedError(f"{path.name}: {getattr(exc, 'message', exc)}") from None
    return data, rows


def _canonical(name: str, raw: Any) -> Any:
    """The raw value in the shape the normaliser returns, for comparison."""
    if name in _LIST_FIELDS:
        values = raw if isinstance(raw, list) else [raw]
        seen: List[Any] = []
        for v in values:
            v = v.strip() if isinstance(v, str) else v
            if v not in seen:
                seen.append(v)
        return seen
    return raw.strip() if isinstance(raw, str) else raw


def validate_rows(rows: List[Any]) -> List[str]:
    """Every failure as a printable line; empty means the file is clean."""
    failures: List[str] = []
    seen_skus: Dict[str, int] = {}
    for number, row in enumerate(rows, start=1):
        if not isinstance(row, dict):
            failures.append(f"row {number}: not a JSON object")
            continue
        where = f"row {number} ({row.get('sku', '?')})"
        unknown = sorted(set(row) - _PRODUCT_FIELDS - _TAG_FIELDS - {_SIZE_FIELD})
        if unknown:
            failures.append(f"{where}: unknown fields {unknown}")
        if _SIZE_FIELD in row:
            sizes = catalog_service._validated_sizes(row[_SIZE_FIELD])
            if sizes is None:
                failures.append(f"{where}: invalid sizes")
            elif not any(size.variant_sku == row.get("sku") for size in sizes):
                # The demo feed (build_demo_feed.py) needs one size to carry
                # the product sku, so the feed keeps the product's sku.
                failures.append(f"{where}: no size has the product sku")
        try:
            item = AdminCatalogImportRow.model_validate(
                {k: row[k] for k in _PRODUCT_FIELDS if k in row}
            )
        except ValidationError as exc:
            fields = sorted({str(e["loc"][0]) for e in exc.errors() if e["loc"]})
            failures.append(f"{where}: invalid product fields {fields}")
            continue
        if item.sku in seen_skus:
            failures.append(f"{where}: repeats the sku of row {seen_skus[item.sku]}")
        seen_skus.setdefault(item.sku, number)

        cleaned = catalog_service._clean_row(row)
        tags = catalog_service.normalise_tags(cleaned)
        for name in sorted(tags.invalid):
            failures.append(f"{where}: {name}={cleaned.get(name)!r} is DROPPED")
        for name, value in tags.supplied.items():
            raw = cleaned.get(name)
            if raw is not None and value != _canonical(name, raw):
                failures.append(
                    f"{where}: {name}={raw!r} normalises to {value!r} (not canonical)"
                )
        supplied = tags.supplied
        if "sub_type" in supplied and "category" not in supplied:
            failures.append(f"{where}: sub_type without category")
        if supplied.get("sub_type") and supplied.get("category"):
            if SUB_TYPE_CATEGORY[supplied["sub_type"]] != supplied["category"]:
                failures.append(f"{where}: sub_type is not in its category")
        main = supplied.get("main_colour")
        if main and main not in supplied.get("colour_families", []):
            failures.append(f"{where}: main_colour is not in colour_families")
    return failures


# --- Admin API -------------------------------------------------------------------


def _is_loopback_http(url: str) -> bool:
    """True for http:// URLs whose host is localhost or a loopback IP."""
    try:
        parts = urlsplit(url)
        host = parts.hostname or ""
    except ValueError:
        return False
    if parts.scheme != "http" or not host:
        return False
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def check_api_url(api: str) -> None:
    """The admin key must not travel in clear: --api is https://, or http://
    on a loopback host (the admin API's SSH tunnel)."""
    try:
        parts = urlsplit(api)
    except ValueError:
        raise SeedError("--api is not a valid URL") from None
    if parts.scheme == "https" and parts.hostname:
        return
    if _is_loopback_http(api):
        return
    raise SeedError(
        "--api must be https://, or http:// on localhost/127.0.0.1 (SSH tunnel);"
        " the admin key is never sent over plain http to another host"
    )


class AdminClient:
    def __init__(self, base_url: str, admin_key: str) -> None:
        import httpx

        self._http = httpx.Client(
            base_url=base_url.rstrip("/"),
            headers={"X-Admin-Key": admin_key},
            timeout=httpx.Timeout(30.0, read=300.0),
        )

    def close(self) -> None:
        self._http.close()

    def call(self, method: str, path: str, ok: Tuple[int, ...], **kwargs) -> Any:
        import httpx

        try:
            response = self._http.request(method, path, **kwargs)
        except httpx.HTTPError as exc:
            raise SeedError(f"{method} {path}: {type(exc).__name__}") from None
        if response.status_code not in ok:
            raise SeedError(
                f"{method} {path}: HTTP {response.status_code} {_error_code(response)}"
            )
        if response.status_code == 204 or not response.content:
            return None
        return response.json()

    def status_of(self, method: str, path: str) -> int:
        import httpx

        try:
            return self._http.request(method, path).status_code
        except httpx.HTTPError as exc:
            raise SeedError(f"{method} {path}: {type(exc).__name__}") from None


def _error_code(response: Any) -> str:
    """Only the error code or the HTTP reason; never the body."""
    try:
        body = response.json()
    except ValueError:
        return response.reason_phrase or ""
    if isinstance(body, dict):
        error = body.get("error")
        if isinstance(error, dict) and isinstance(error.get("code"), str):
            return error["code"]
    return response.reason_phrase or ""


def ensure_brand(client: AdminClient, image_host: str) -> Tuple[Dict[str, Any], str]:
    """Create the brand or reuse it; make sure the origin, the image host and
    complete_look are on. Returns (brand, 'created' | 'reused')."""
    path = f"/admin/brands/{SLUG}"
    code = client.status_of("GET", path)
    if code == 404:
        client.call(
            "POST",
            "/admin/brands",
            (201,),
            json={
                "slug": SLUG,
                "name": BRAND_NAME,
                "allowed_origins": [ALLOWED_ORIGIN],
                "image_hosts": [image_host],
            },
        )
        state = "created"
    elif code == 200:
        state = "reused"
    else:
        raise SeedError(f"GET {path}: HTTP {code}")
    brand = client.call("GET", path, (200,))

    patch: Dict[str, Any] = {}
    flags = dict(brand.get("enabled_features") or {})
    if not flags.get("complete_look"):
        flags["complete_look"] = True
        patch["enabled_features"] = {
            k: bool(flags.get(k)) for k in ("complete_look", "style_owned", "tryon")
        }
    origins = list(brand.get("allowed_origins") or [])
    if ALLOWED_ORIGIN not in origins:
        patch["allowed_origins"] = origins + [ALLOWED_ORIGIN]
    hosts = list(brand.get("image_hosts") or [])
    if image_host not in hosts:
        patch["image_hosts"] = hosts + [image_host]
    if patch:
        brand = client.call("PATCH", path, (200,), json=patch)
    return brand, state


def _read_keys_file() -> Dict[str, Any]:
    try:
        data = json.loads(KEYS_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _write_keys_file(data: Dict[str, Any]) -> None:
    """Write atomically with 0600; the directory is 0700."""
    PRIVATE_DIR.mkdir(parents=True, exist_ok=True)
    os.chmod(PRIVATE_DIR, 0o700)
    tmp = KEYS_FILE.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(data, handle, indent=2)
            handle.write("\n")
    except BaseException:
        tmp.unlink(missing_ok=True)
        raise
    os.replace(tmp, KEYS_FILE)
    os.chmod(KEYS_FILE, 0o600)


def ensure_keys(client: AdminClient, api: str) -> Dict[str, Tuple[str, str]]:
    """One active key per kind. Returns {kind: (key_prefix, 'created'|'reused')}."""
    listed = client.call("GET", f"/admin/brands/{SLUG}/keys", (200,))
    active = {(k["kind"], k["key_prefix"]) for k in listed if not k.get("revoked_at")}
    stored = _read_keys_file()
    keys: Dict[str, Any] = dict(stored.get("keys") or {})
    if stored.get("api") not in (None, api):
        keys = {}  # keys from another server are no use here

    result: Dict[str, Tuple[str, str]] = {}
    changed = False
    for kind in KEY_KINDS:
        entry = keys.get(kind) or {}
        if entry.get("key") and (kind, entry.get("key_prefix")) in active:
            result[kind] = (entry["key_prefix"], "reused")
            continue
        created = client.call(
            "POST",
            f"/admin/brands/{SLUG}/keys",
            (201,),
            json={"kind": kind, "label": f"demo seed {kind}"},
        )
        keys[kind] = {"key": created["key"], "key_prefix": created["key_prefix"]}
        result[kind] = (created["key_prefix"], "created")
        changed = True
        # Save after each key so a later failure does not lose this one.
        _write_keys_file({"slug": SLUG, "api": api, "keys": keys})
    if not changed and KEYS_FILE.exists():
        os.chmod(KEYS_FILE, 0o600)
    return result


def import_products(client: AdminClient, data: bytes) -> Dict[str, Any]:
    return client.call(
        "POST",
        f"/admin/brands/{SLUG}/catalog/import",
        (200,),
        files={"file": ("demo_brand_products.json", data, "application/json")},
        data={"with_tags": "true"},
    )


# --- Main ----------------------------------------------------------------------


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--products", type=Path, default=DEFAULT_PRODUCTS)
    parser.add_argument("--image-base", default=DEFAULT_IMAGE_BASE)
    parser.add_argument("--api", default=DEFAULT_API)
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="validate the product file locally; no HTTP",
    )
    args = parser.parse_args(argv)

    try:
        check_api_url(args.api)
        data, rows = load_products(args.products, args.image_base)
        failures = validate_rows(rows)
        if failures:
            for line in failures:
                print(f"FAIL {line}")
            print(f"dry run: {len(failures)} failure(s) in {len(rows)} rows")
            return 1
        if args.dry_run:
            print(f"dry run: OK, {len(rows)} rows, every tag normalises unchanged")
            return 0

        admin_key = os.environ.get(ADMIN_KEY_ENV, "")
        if not admin_key:
            raise SeedError(f"set {ADMIN_KEY_ENV} in the environment")
        image_host = urlsplit(args.image_base).hostname or ""
        client = AdminClient(args.api, admin_key)
        try:
            _, state = ensure_brand(client, image_host.lower())
            keys = ensure_keys(client, args.api.rstrip("/"))
            sync = import_products(client, data)
        finally:
            client.close()
    except SeedError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    print(f"slug: {SLUG} ({state})")
    for kind in KEY_KINDS:
        prefix, how = keys[kind]
        print(f"{kind} key prefix: {prefix} ({how})")
    print(f"import counts: {json.dumps(sync.get('counts') or {}, sort_keys=True)}")
    if sync.get("error"):
        # Row numbers only (catalog_service never puts values in this text).
        print(f"import notes: {sync['error']}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
