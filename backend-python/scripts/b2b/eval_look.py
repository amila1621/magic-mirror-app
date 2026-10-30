#!/usr/bin/env python3
"""
Golden-set evaluation of "complete my look" (B2B Implementation Plan, task
P2-13, gate G2-2 latency and G2-3 human review).

For every photo in the golden folder it calls a running API the way the widget
does: POST /b2b/session (widget key), POST /b2b/recognize (the photo), then a
JSON-mode POST /b2b/match for each picked item, then DELETE /b2b/session. It
records per call the latency, status and error code, the recognised items and
the products returned, and writes a local review sheet with a pass/fail column
for the reviewer.

Photo folder (default seed_data/b2b/private/golden/, gitignored):
    look01.jpg          JPEG, PNG or WebP, at most 10 MB
    look01.json         optional sidecar for that photo:
                        {"request_text": "for a summer wedding",
                         "language": "fi",
                         "items": "all" | "first" | ["i1", "i2"],
                         "primary_item": "i2",
                         "note": "what a good look should contain"}

The widget key comes from the environment variable B2B_WIDGET_KEY or, failing
that, from the keys file written by seed_demo_brand.py
(seed_data/b2b/private/demo-brand.keys.json). It is never taken from the
command line and never printed or written out; only its prefix is shown.

Photos go only to --api, which must be a local host (127.0.0.1, localhost,
::1) unless --allow-remote is given. Redirects are not followed and proxy
environment variables are ignored.

Output (default seed_data/b2b/private/eval-<UTC timestamp>/, directory 0700,
files 0600):
    review.html   thumbnails (data URIs), recognised items, products with
                  reasons; pass/fail + notes per look, saved in the browser and
                  exportable as CSV with the "Download judgements" button
    review.csv    one row per look with empty "verdict" and "notes" columns
    calls.csv     one row per HTTP call: latency, status, error code
    results.json  everything above in one structured file

Prompt-cache token counts are not in the API responses; they are in the
server log lines "b2b_ai ... usage ... cache_write=... cache_read=..." and
"b2b recognition cache: ...".

Usage (from backend-python/, API running on :8000, demo brand seeded):
    python scripts/b2b/eval_look.py --dry-run
    python scripts/b2b/eval_look.py
    python scripts/b2b/eval_look.py --photos ~/golden --items all --language fi
    python scripts/b2b/eval_look.py --tally seed_data/b2b/private/eval-.../review.csv
"""

import argparse
import base64
import csv
import html
import io
import ipaddress
import json
import math
import os
import sys
import time
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlsplit

BACKEND_ROOT = Path(__file__).resolve().parents[2]
PRIVATE_DIR = BACKEND_ROOT / "seed_data" / "b2b" / "private"
DEFAULT_PHOTOS = PRIVATE_DIR / "golden"
DEFAULT_KEYS_FILE = PRIVATE_DIR / "demo-brand.keys.json"
DEFAULT_API = "http://127.0.0.1:8000"
DEFAULT_HOST_ORIGIN = "http://localhost:5173"
API_PREFIX = "/api/v1/b2b"
WIDGET_KEY_ENV = "B2B_WIDGET_KEY"

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_REQUEST_TEXT = 300
MAX_ITEMS_PER_RECOGNITION = 6
# B2B_MATCHES_PER_RECOGNITION default; a 6th /match on one token is match_limit.
DEFAULT_MAX_MATCHES = 5
GATE_P95_SECONDS = 8.0
GATE_PASS_LOOKS = 17
THUMB_PX = 360

CONTENT_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}
SIDECAR_FIELDS = {"request_text", "language", "items", "primary_item", "note"}
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
RETRYABLE_429 = {"rate_limited"}


class EvalError(Exception):
    """A failure whose message is safe to print (no keys, no bodies)."""


# --- Inputs ----------------------------------------------------------------------


@dataclass
class Photo:
    path: Path
    content_type: str
    size: int
    sidecar: Dict[str, Any] = field(default_factory=dict)
    problems: List[str] = field(default_factory=list)


def _sniff(head: bytes) -> Optional[str]:
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp"
    return None


def _check_sidecar(data: Any) -> List[str]:
    if not isinstance(data, dict):
        return ["sidecar is not a JSON object"]
    problems = []
    unknown = sorted(set(data) - SIDECAR_FIELDS)
    if unknown:
        problems.append(f"sidecar has unknown fields {unknown}")
    text = data.get("request_text")
    if text is not None and (not isinstance(text, str) or len(text) > MAX_REQUEST_TEXT):
        problems.append(f"request_text must be a string of at most {MAX_REQUEST_TEXT}")
    lang = data.get("language")
    if lang is not None and (not isinstance(lang, str) or not 2 <= len(lang) <= 35):
        problems.append("language must be a language tag such as 'fi' or 'en-GB'")
    items = data.get("items")
    if items is not None and items not in ("all", "first"):
        if not (
            isinstance(items, list)
            and items
            and all(isinstance(i, str) and i.startswith("i") for i in items)
        ):
            problems.append("items must be 'all', 'first' or a list like ['i1']")
    primary = data.get("primary_item")
    if primary is not None and not (
        isinstance(primary, str) and primary.startswith("i")
    ):
        problems.append("primary_item must be an item id like 'i1'")
    if data.get("note") is not None and not isinstance(data["note"], str):
        problems.append("note must be a string")
    return problems


def discover_photos(folder: Path) -> List[Photo]:
    if not folder.is_dir():
        raise EvalError(f"photo folder not found: {folder}")
    photos: List[Photo] = []
    for path in sorted(folder.iterdir(), key=lambda p: p.name.lower()):
        if not path.is_file() or path.name.startswith("."):
            continue
        ctype = CONTENT_TYPES.get(path.suffix.lower())
        if ctype is None:
            continue
        size = path.stat().st_size
        photo = Photo(path=path, content_type=ctype, size=size)
        if size == 0:
            photo.problems.append("file is empty")
        elif size > MAX_IMAGE_BYTES:
            photo.problems.append("file is larger than 10 MB (the API refuses it)")
        with path.open("rb") as handle:
            sniffed = _sniff(handle.read(16))
        if sniffed is None:
            photo.problems.append("not a JPEG, PNG or WebP file")
        elif sniffed != ctype:
            photo.content_type = sniffed  # send the real type, but say so
            photo.problems.append(f"extension says {ctype}, content is {sniffed}")
        sidecar_path = path.with_suffix(".json")
        if sidecar_path.is_file():
            try:
                data = json.loads(sidecar_path.read_text(encoding="utf-8"))
            except (OSError, ValueError) as exc:
                photo.problems.append(f"sidecar {sidecar_path.name}: {exc}")
            else:
                issues = _check_sidecar(data)
                photo.problems.extend(f"{sidecar_path.name}: {i}" for i in issues)
                if not issues:
                    photo.sidecar = data
        photos.append(photo)
    return photos


def _blocking(photo: Photo) -> List[str]:
    """Problems that stop the photo from being sent."""
    return [p for p in photo.problems if not p.startswith("extension says")]


def load_widget_key(keys_file: Path) -> Tuple[str, str, str]:
    """(key, display prefix, source). Never returns the key in a message."""
    env_key = os.environ.get(WIDGET_KEY_ENV, "").strip()
    if env_key:
        return env_key, _prefix(env_key), f"${WIDGET_KEY_ENV}"
    try:
        data = json.loads(keys_file.read_text(encoding="utf-8"))
    except OSError:
        raise EvalError(
            f"no {WIDGET_KEY_ENV} and keys file not found: {keys_file} "
            "(run scripts/b2b/seed_demo_brand.py first)"
        ) from None
    except ValueError:
        raise EvalError(f"keys file is not valid JSON: {keys_file}") from None
    entry = ((data or {}).get("keys") or {}).get("widget") or {}
    key = entry.get("key")
    if not isinstance(key, str) or not key.strip():
        raise EvalError(f"keys file has no keys.widget.key: {keys_file}")
    prefix = entry.get("key_prefix") or _prefix(key)
    return key.strip(), str(prefix), keys_file.name


def _prefix(key: str) -> str:
    """The public part of a brand key (7-char kind tag + key_prefix), as the
    admin API lists it; nothing of the secret after the following "_"."""
    end = key.find("_", 7)
    return key[:end] + "_..." if 7 < end <= 24 else "***"


def check_api_url(url: str, allow_remote: bool) -> str:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise EvalError("--api must be an http:// or https:// URL with a host")
    if parts.username or parts.password:
        raise EvalError("--api must not contain credentials")
    if parts.query or parts.fragment or parts.path not in ("", "/"):
        raise EvalError("--api must be the server root, e.g. http://127.0.0.1:8000")
    host = parts.hostname.lower()
    local = host in LOCAL_HOSTS
    if not local:
        try:
            local = ipaddress.ip_address(host).is_loopback
        except ValueError:
            local = False
    if not local and not allow_remote:
        raise EvalError(
            f"refusing non-local API host {host!r}: photos are only sent to "
            "localhost unless --allow-remote is given"
        )
    return f"{parts.scheme}://{parts.netloc}"


# --- HTTP ------------------------------------------------------------------------


@dataclass
class Call:
    photo: str
    kind: str  # session | recognize | match | end_session
    item_id: str = ""
    status: int = 0
    latency_ms: float = 0.0
    error_code: str = ""
    retries: int = 0
    waited_s: float = 0.0
    request_id: str = ""


class WidgetClient:
    def __init__(self, base_url: str, timeout: float, max_retries: int) -> None:
        import httpx

        self._httpx = httpx
        self._http = httpx.Client(
            base_url=base_url,
            timeout=httpx.Timeout(timeout),
            follow_redirects=False,
            trust_env=False,  # never route photos through a proxy from the env
        )
        self._max_retries = max_retries

    def close(self) -> None:
        self._http.close()

    def request(
        self, call: Call, method: str, path: str, **kwargs: Any
    ) -> Optional[Any]:
        """Send, retrying 429 rate_limited after retry_after. Fills ``call``
        (latency of the final attempt only) and returns the JSON body or None."""
        while True:
            started = time.perf_counter()
            try:
                response = self._http.request(method, API_PREFIX + path, **kwargs)
            except self._httpx.HTTPError as exc:
                call.latency_ms = (time.perf_counter() - started) * 1000
                call.error_code = f"transport:{type(exc).__name__}"
                return None
            call.latency_ms = (time.perf_counter() - started) * 1000
            call.status = response.status_code
            call.request_id = response.headers.get("x-request-id", "")
            body = _json(response)
            error = body.get("error") if isinstance(body, dict) else None
            code = error.get("code") if isinstance(error, dict) else None
            call.error_code = str(code) if code and response.status_code >= 400 else ""
            if response.status_code >= 400 and not call.error_code:
                call.error_code = f"http_{response.status_code}"
            if (
                response.status_code == 429
                and call.error_code in RETRYABLE_429
                and call.retries < self._max_retries
            ):
                wait = _retry_after(response, error)
                call.retries += 1
                call.waited_s += wait
                print(f"    429 {call.error_code}, waiting {wait:.0f}s", flush=True)
                time.sleep(wait)
                continue
            return body


def _json(response: Any) -> Any:
    if not response.content:
        return None
    try:
        return response.json()
    except ValueError:
        return None


def _retry_after(response: Any, error: Optional[Dict[str, Any]]) -> float:
    value = (error or {}).get("retry_after") or response.headers.get("retry-after")
    try:
        return min(max(float(value), 1.0), 120.0)
    except (TypeError, ValueError):
        return 10.0


# --- Run -------------------------------------------------------------------------


def _pick_items(items: List[Dict[str, Any]], mode: Any, max_matches: int) -> List[str]:
    ids = [i.get("item_id") for i in items if i.get("item_id")]
    if not ids:
        return []
    if mode == "first":
        chosen = ids[:1]
    elif isinstance(mode, list):
        chosen = [i for i in mode if i in ids] or ids[:1]
    else:
        chosen = ids
    return chosen[:max_matches]


def _item_summary(item: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "item_id": item.get("item_id"),
        "label": item.get("label"),
        "category": item.get("category"),
        "sub_type": item.get("sub_type"),
        "colours": [
            c.get("family") + (f" {c['hex']}" if c.get("hex") else "")
            for c in item.get("colours") or []
            if isinstance(c, dict) and c.get("family")
        ],
        "pattern": item.get("pattern"),
        "pattern_scale": item.get("pattern_scale"),
        # Not in the public RecognizeResponse today; kept if it ever appears.
        "audience": item.get("audience"),
    }


def _product_summary(p: Dict[str, Any]) -> Dict[str, Any]:
    return {
        k: p.get(k)
        for k in (
            "sku",
            "name",
            "reason",
            "reason_key",
            "price",
            "currency",
            "url",
            "image_url",
            "tryon_available",
        )
    }


def run_photo(
    client: WidgetClient,
    photo: Photo,
    key: str,
    args: argparse.Namespace,
    calls: List[Call],
) -> Dict[str, Any]:
    name = photo.path.name
    side = photo.sidecar
    language = side.get("language") or args.language
    request_text = (
        side.get("request_text") if "request_text" in side else args.request_text
    )
    result: Dict[str, Any] = {
        "photo": name,
        "request_text": request_text,
        "language": language,
        "note": side.get("note"),
        "items": [],
        "multi_item": None,
        "looks": [],
        "error": None,
    }

    session_call = Call(photo=name, kind="session")
    body: Dict[str, Any] = {"host_origin": args.host_origin}
    if language:
        body["language"] = language
    data = client.request(
        session_call, "POST", "/session", json=body, headers={"X-Brand-Key": key}
    )
    calls.append(session_call)
    token = data.get("session_token") if isinstance(data, dict) else None
    if session_call.status != 201 or not token:
        result["error"] = f"session: {session_call.error_code or session_call.status}"
        return result
    auth = {"Authorization": f"Bearer {token}"}

    try:
        rec_call = Call(photo=name, kind="recognize")
        form = {"language": language} if language else None
        with photo.path.open("rb") as handle:
            data = client.request(
                rec_call,
                "POST",
                "/recognize",
                headers=auth,
                files={
                    "image": (
                        "photo" + photo.path.suffix.lower(),
                        handle,
                        photo.content_type,
                    )
                },
                data=form,
            )
        calls.append(rec_call)
        result["recognize"] = {
            "status": rec_call.status,
            "latency_ms": round(rec_call.latency_ms),
            "error_code": rec_call.error_code,
        }
        if rec_call.status != 200 or not isinstance(data, dict):
            result["error"] = f"recognize: {rec_call.error_code or rec_call.status}"
            return result
        items = data.get("items") or []
        result["items"] = [_item_summary(i) for i in items if isinstance(i, dict)]
        result["multi_item"] = data.get("multi_item")
        rec_token = data.get("recognition_token")

        mode = side.get("items", args.items)
        chosen = _pick_items(result["items"], mode, args.max_matches)
        primary = side.get("primary_item")
        if primary not in chosen:
            primary = chosen[0] if chosen else None
        for item_id in chosen:
            match_call = Call(photo=name, kind="match", item_id=item_id)
            payload: Dict[str, Any] = {
                "recognition_token": rec_token,
                "item_id": item_id,
            }
            if request_text:
                payload["request_text"] = request_text
            if language:
                payload["language"] = language
            data = client.request(
                match_call, "POST", "/match", headers=auth, json=payload
            )
            calls.append(match_call)
            look: Dict[str, Any] = {
                "item_id": item_id,
                "primary": item_id == primary,
                "status": match_call.status,
                "latency_ms": round(match_call.latency_ms),
                "error_code": match_call.error_code,
                "look_id": None,
                "look_note": None,
                "empty_reason": None,
                "products": [],
            }
            if match_call.status == 200 and isinstance(data, dict):
                look["look_id"] = data.get("look_id")
                look["look_note"] = data.get("look_note")
                look["empty_reason"] = data.get("empty_reason")
                look["products"] = [
                    _product_summary(p)
                    for p in data.get("products") or []
                    if isinstance(p, dict)
                ]
            result["looks"].append(look)
            if args.pause:
                time.sleep(args.pause)
    finally:
        end_call = Call(photo=name, kind="end_session")
        client.request(end_call, "DELETE", "/session", headers=auth)
        calls.append(end_call)
    return result


# --- Stats -----------------------------------------------------------------------


def percentile(values: List[float], pct: float) -> Optional[float]:
    """Nearest-rank percentile; None for no values."""
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, math.ceil(pct / 100 * len(ordered)))
    return ordered[rank - 1]


def latency_stats(calls: List[Call]) -> Dict[str, Dict[str, Any]]:
    stats: Dict[str, Dict[str, Any]] = {}
    for kind in ("session", "recognize", "match"):
        ok = [c.latency_ms for c in calls if c.kind == kind and 200 <= c.status < 300]
        total = sum(1 for c in calls if c.kind == kind)
        stats[kind] = {
            "calls": total,
            "ok": len(ok),
            "p50_ms": _round(percentile(ok, 50)),
            "p95_ms": _round(percentile(ok, 95)),
            "max_ms": _round(max(ok) if ok else None),
        }
    return stats


def _round(value: Optional[float]) -> Optional[int]:
    return None if value is None else int(round(value))


def error_counts(calls: List[Call]) -> Dict[str, int]:
    counts: Dict[str, int] = {}
    for c in calls:
        if c.error_code:
            label = f"{c.kind}:{c.error_code}"
            counts[label] = counts.get(label, 0) + 1
    return dict(sorted(counts.items()))


# --- Output ----------------------------------------------------------------------


def _private_write(path: Path, data: bytes) -> None:
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "wb") as handle:
        handle.write(data)
    os.chmod(path, 0o600)


def _csv_bytes(header: List[str], rows: List[List[Any]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(header)
    writer.writerows(rows)
    return buf.getvalue().encode("utf-8")


def thumbnail_uri(photo: Photo) -> str:
    """A small JPEG data URI if Pillow is available, else the original bytes."""
    try:
        from PIL import Image, ImageOps

        with Image.open(photo.path) as img:
            img = ImageOps.exif_transpose(img)
            img.thumbnail((THUMB_PX, THUMB_PX))
            out = io.BytesIO()
            img.convert("RGB").save(out, "JPEG", quality=80)
        data, ctype = out.getvalue(), "image/jpeg"
    except Exception:
        data, ctype = photo.path.read_bytes(), photo.content_type
    return f"data:{ctype};base64,{base64.b64encode(data).decode('ascii')}"


def review_rows(results: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """One row per look; a photo with no look still gets one row to judge."""
    rows = []
    for r in results:
        items = {i["item_id"]: i for i in r["items"]}
        looks = r["looks"] or [None]
        for look in looks:
            item = items.get(look["item_id"]) if look else None
            products = look["products"] if look else []
            rows.append(
                {
                    "photo": r["photo"],
                    "item_id": look["item_id"] if look else "",
                    "primary": "yes" if (look is None or look["primary"]) else "",
                    "item": _item_text(item) if item else "",
                    "request_text": r["request_text"] or "",
                    "look_id": (look or {}).get("look_id") or "",
                    "outcome": _outcome(r, look),
                    "products": " | ".join(f"{p['sku']} {p['name']}" for p in products),
                    "verdict": "",
                    "notes": "",
                }
            )
    return rows


def _item_text(item: Dict[str, Any]) -> str:
    parts = [item.get("category") or "?"]
    if item.get("sub_type"):
        parts.append(f"/{item['sub_type']}")
    text = "".join(parts)
    if item.get("colours"):
        text += " " + ",".join(item["colours"])
    if item.get("pattern"):
        text += f" {item['pattern']}"
    return text


def _outcome(result: Dict[str, Any], look: Optional[Dict[str, Any]]) -> str:
    if look is None:
        return result["error"] or "no items recognised"
    if look["error_code"]:
        return f"match error {look['error_code']}"
    if look["empty_reason"]:
        return f"empty: {look['empty_reason']}"
    return f"{len(look['products'])} products"


REVIEW_HEADER = [
    "photo",
    "item_id",
    "primary",
    "item",
    "request_text",
    "look_id",
    "outcome",
    "products",
    "verdict",
    "notes",
]

_CSS = """
body{font:14px/1.4 system-ui,sans-serif;margin:24px;color:#222}
h1{font-size:20px} table.stats{border-collapse:collapse;margin:8px 0 16px}
table.stats td,table.stats th{border:1px solid #ccc;padding:4px 8px;text-align:right}
.photo{border:1px solid #ccc;border-radius:8px;padding:12px;margin:16px 0;display:flex;gap:16px}
.photo>img{width:240px;height:auto;object-fit:contain;border-radius:4px;align-self:flex-start}
.meta{flex:1;min-width:0} .err{color:#b00020;font-weight:600}
.look{border-top:1px dashed #ccc;margin-top:10px;padding-top:8px}
.look.primary{background:#f6fbff}
.prods{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}
.prod{width:150px;font-size:12px;border:1px solid #eee;border-radius:6px;padding:6px}
.prod img{width:100%;height:120px;object-fit:cover;background:#f3f3f3}
.judge{margin-top:6px} .judge textarea{width:100%;height:40px}
.muted{color:#777} code{font-size:12px}
"""

_JS = """
const KEY = 'eval-look:' + document.body.dataset.run;
const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
document.querySelectorAll('.judge').forEach(j => {
  const id = j.dataset.row, s = saved[id] || {};
  if (s.verdict) { const r = j.querySelector(`input[value="${s.verdict}"]`); if (r) r.checked = true; }
  j.querySelector('textarea').value = s.notes || '';
  j.addEventListener('input', () => {
    const v = j.querySelector('input:checked');
    saved[id] = {verdict: v ? v.value : '', notes: j.querySelector('textarea').value};
    localStorage.setItem(KEY, JSON.stringify(saved)); tally();
  });
});
function tally() {
  let pass = 0, fail = 0, todo = 0;
  document.querySelectorAll('.judge[data-primary="yes"]').forEach(j => {
    const v = (saved[j.dataset.row] || {}).verdict;
    if (v === 'pass') pass++; else if (v === 'fail') fail++; else todo++;
  });
  document.getElementById('tally').textContent =
    `Primary looks: ${pass} pass, ${fail} fail, ${todo} not judged (gate G2-3: >= 17 of 20 pass)`;
}
tally();
document.getElementById('dl').onclick = () => {
  const rows = [['photo','item_id','primary','look_id','verdict','notes']];
  document.querySelectorAll('.judge').forEach(j => {
    const s = saved[j.dataset.row] || {};
    rows.push([j.dataset.photo, j.dataset.item, j.dataset.primary, j.dataset.look,
               s.verdict || '', s.notes || '']);
  });
  const csv = rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv + '\\n'], {type: 'text/csv'}));
  a.download = 'judgements.csv'; a.click();
};
"""


def _e(value: Any) -> str:
    return html.escape("" if value is None else str(value), quote=True)


def _safe_href(url: Any) -> str:
    """Only http(s) links from the API response are rendered as links/images."""
    text = str(url or "")
    return text if urlsplit(text).scheme in ("http", "https") else ""


def render_html(
    run_id: str,
    meta: Dict[str, Any],
    stats: Dict[str, Dict[str, Any]],
    errors: Dict[str, int],
    results: List[Dict[str, Any]],
    thumbs: Dict[str, str],
    show_product_images: bool,
) -> str:
    out = [
        "<!doctype html><html><head><meta charset='utf-8'>",
        "<meta name='referrer' content='no-referrer'>",
        f"<title>Look eval {_e(run_id)}</title><style>{_CSS}</style></head>",
        f"<body data-run='{_e(run_id)}'>",
        f"<h1>Complete-my-look golden set: {_e(run_id)}</h1>",
        "<p class='muted'>"
        + " &middot; ".join(f"{_e(k)}: {_e(v)}" for k, v in meta.items())
        + "</p>",
        "<table class='stats'><tr><th>call</th><th>calls</th><th>ok</th>"
        "<th>p50 ms</th><th>p95 ms</th><th>max ms</th></tr>",
    ]
    for kind, s in stats.items():
        out.append(
            f"<tr><td>{kind}</td><td>{s['calls']}</td><td>{s['ok']}</td>"
            f"<td>{_e(s['p50_ms'])}</td><td>{_e(s['p95_ms'])}</td><td>{_e(s['max_ms'])}</td></tr>"
        )
    out.append("</table>")
    if errors:
        out.append(
            "<p class='err'>Errors: "
            + ", ".join(f"{_e(k)} &times; {v}" for k, v in errors.items())
            + "</p>"
        )
    out.append(
        "<p>Judge each look; the <b>primary</b> look of each photo counts for gate "
        "G2-3. Judgements are kept in this browser; <button id='dl'>Download "
        "judgements CSV</button> <span id='tally'></span></p>"
        "<p class='muted'>Prompt-cache token counts are in the server log "
        "(<code>b2b_ai ... usage</code>, <code>b2b recognition cache</code>).</p>"
    )

    row = 0
    for r in results:
        out.append("<div class='photo'>")
        if r["photo"] in thumbs:
            out.append(f"<img alt='' src='{thumbs[r['photo']]}'>")
        out.append(f"<div class='meta'><h3>{_e(r['photo'])}</h3>")
        if r.get("request_text"):
            out.append(f"<div>Request: <i>{_e(r['request_text'])}</i></div>")
        if r.get("language"):
            out.append(f"<div class='muted'>Language: {_e(r['language'])}</div>")
        if r.get("note"):
            out.append(f"<div class='muted'>Expectation: {_e(r['note'])}</div>")
        rec = r.get("recognize")
        if rec:
            out.append(
                f"<div class='muted'>recognize: HTTP {rec['status']} in "
                f"{rec['latency_ms']} ms {_e(rec['error_code'])}</div>"
            )
        if r["error"]:
            out.append(f"<div class='err'>{_e(r['error'])}</div>")
        if r["items"]:
            out.append(
                "<div><b>Recognised</b> (multi_item=" f"{_e(r['multi_item'])}):<ul>"
            )
            for i in r["items"]:
                aud = f" audience={_e(i['audience'])}" if i.get("audience") else ""
                out.append(
                    f"<li><code>{_e(i['item_id'])}</code> {_e(i['label'])} "
                    f"&mdash; {_e(_item_text(i))} ({_e(i['pattern_scale'])}){aud}</li>"
                )
            out.append("</ul></div>")
        looks = r["looks"] or [None]
        for look in looks:
            row += 1
            primary = "yes" if (look is None or look["primary"]) else ""
            cls = "look primary" if primary else "look"
            out.append(f"<div class='{cls}'>")
            if look:
                out.append(
                    f"<div><b>Look for {_e(look['item_id'])}</b>"
                    f"{' (primary)' if primary else ''}: HTTP {look['status']} in "
                    f"{look['latency_ms']} ms &middot; {_e(_outcome(r, look))}</div>"
                )
                if look["look_note"]:
                    out.append(f"<div>Note: {_e(look['look_note'])}</div>")
                out.append("<div class='prods'>")
                for p in look["products"]:
                    img = _safe_href(p.get("image_url")) if show_product_images else ""
                    url = _safe_href(p.get("url"))
                    reason = p.get("reason") or (
                        f"[{p['reason_key']}]" if p.get("reason_key") else ""
                    )
                    price = (
                        f"{_e(p['price'])} {_e(p['currency'] or '')}"
                        if p.get("price")
                        else ""
                    )
                    out.append("<div class='prod'>")
                    if img:
                        out.append(f"<img alt='' loading='lazy' src='{_e(img)}'>")
                    name = _e(p.get("name"))
                    if url:
                        name = f"<a href='{_e(url)}' rel='noreferrer' target='_blank'>{name}</a>"
                    out.append(
                        f"<div><code>{_e(p.get('sku'))}</code> {name}</div>"
                        f"<div class='muted'>{price}</div><div>{_e(reason)}</div></div>"
                    )
                out.append("</div>")
            else:
                out.append(f"<div><b>No look</b>: {_e(_outcome(r, None))}</div>")
            look_id = (look or {}).get("look_id") or ""
            item_id = look["item_id"] if look else ""
            out.append(
                f"<div class='judge' data-row='{row}' data-photo='{_e(r['photo'])}' "
                f"data-item='{_e(item_id)}' data-primary='{primary}' data-look='{_e(look_id)}'>"
                f"<label><input type='radio' name='v{row}' value='pass'> pass</label> "
                f"<label><input type='radio' name='v{row}' value='fail'> fail</label>"
                "<textarea placeholder='notes'></textarea></div></div>"
            )
        out.append("</div></div>")
    out.append(f"<script>{_JS}</script></body></html>")
    return "\n".join(out)


def write_outputs(
    out_dir: Path,
    run_id: str,
    meta: Dict[str, Any],
    photos: List[Photo],
    results: List[Dict[str, Any]],
    calls: List[Call],
    show_product_images: bool,
) -> Dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    os.chmod(out_dir, 0o700)
    stats = latency_stats(calls)
    errors = error_counts(calls)
    rows = review_rows(results)

    _private_write(
        out_dir / "results.json",
        json.dumps(
            {
                "run": run_id,
                "meta": meta,
                "latency": stats,
                "errors": errors,
                "results": results,
                "calls": [asdict(c) for c in calls],
            },
            indent=2,
            ensure_ascii=False,
        ).encode("utf-8"),
    )
    call_fields = list(Call.__dataclass_fields__)
    _private_write(
        out_dir / "calls.csv",
        _csv_bytes(
            call_fields,
            [
                [round(v, 1) if isinstance(v, float) else v for v in asdict(c).values()]
                for c in calls
            ],
        ),
    )
    _private_write(
        out_dir / "review.csv",
        _csv_bytes(REVIEW_HEADER, [[r[h] for h in REVIEW_HEADER] for r in rows]),
    )
    sent = {r["photo"] for r in results}
    thumbs = {p.path.name: thumbnail_uri(p) for p in photos if p.path.name in sent}
    _private_write(
        out_dir / "review.html",
        render_html(
            run_id, meta, stats, errors, results, thumbs, show_product_images
        ).encode("utf-8"),
    )
    return {"stats": stats, "errors": errors, "rows": rows}


# --- Tally -----------------------------------------------------------------------


def tally(path: Path) -> int:
    """Count verdicts in review.csv or the browser's judgements.csv."""
    try:
        with path.open(newline="", encoding="utf-8") as handle:
            rows = list(csv.DictReader(handle))
    except OSError as exc:
        print(f"error: cannot read {path}: {exc.strerror}", file=sys.stderr)
        return 1
    if not rows or "verdict" not in rows[0]:
        print("error: no 'verdict' column", file=sys.stderr)
        return 1
    primary = [r for r in rows if (r.get("primary") or "").strip().lower() == "yes"]
    counts = {"pass": 0, "fail": 0, "": 0}
    for r in primary:
        v = (r.get("verdict") or "").strip().lower()
        counts[v if v in ("pass", "fail") else ""] += 1
    print(
        f"primary looks: {len(primary)}  pass: {counts['pass']}  "
        f"fail: {counts['fail']}  not judged: {counts['']}"
    )
    all_pass = sum(
        1 for r in rows if (r.get("verdict") or "").strip().lower() == "pass"
    )
    print(f"all looks: {len(rows)}  pass: {all_pass}")
    ok = len(primary) >= 20 and counts["pass"] >= GATE_PASS_LOOKS
    print(
        f"gate G2-3 (>= {GATE_PASS_LOOKS}/20 primary looks pass): "
        + ("PASS" if ok else "NOT MET")
    )
    return 0 if ok else 2


# --- Main ------------------------------------------------------------------------


def _fmt(ms: Optional[int]) -> str:
    return "-" if ms is None else f"{ms / 1000:.2f}s"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="eval_look.py",
        description=(
            "Run the B2B golden photo set through a local API (/session, "
            "/recognize, /match) and write a private review sheet with "
            "latency p50/p95 and a pass/fail column per look."
        ),
        epilog=(
            "The widget key is read from $B2B_WIDGET_KEY or the --keys-file "
            "written by seed_demo_brand.py; never pass it on the command line. "
            "Sidecar <photo>.json: {request_text, language, items, primary_item, "
            "note}. Exit codes: 0 ok, 1 setup error, 2 some calls failed (run) "
            "or gate not met (--tally)."
        ),
    )
    parser.add_argument(
        "--photos",
        type=Path,
        default=DEFAULT_PHOTOS,
        help="folder of .jpg/.jpeg/.png/.webp photos (default: %(default)s)",
    )
    parser.add_argument(
        "--api",
        default=DEFAULT_API,
        help="API server root; must be local unless --allow-remote (default: %(default)s)",
    )
    parser.add_argument(
        "--allow-remote",
        action="store_true",
        help="allow a non-local --api host (photos are uploaded to it)",
    )
    parser.add_argument(
        "--keys-file",
        type=Path,
        default=DEFAULT_KEYS_FILE,
        help="keys file with keys.widget.key, used when $B2B_WIDGET_KEY is unset "
        "(default: %(default)s)",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=None,
        help="output folder (default: seed_data/b2b/private/eval-<UTC timestamp>/)",
    )
    parser.add_argument(
        "--host-origin",
        default=DEFAULT_HOST_ORIGIN,
        help="host_origin sent to /session; must be in the brand's allowed "
        "origins (default: %(default)s)",
    )
    parser.add_argument(
        "--language",
        default=None,
        help="language for every photo unless its sidecar sets one",
    )
    parser.add_argument(
        "--request-text",
        default=None,
        help="shopper request for every photo unless its sidecar sets one",
    )
    parser.add_argument(
        "--items",
        choices=("first", "all"),
        default="first",
        help="which recognised items to /match unless the sidecar says (default: %(default)s)",
    )
    parser.add_argument(
        "--max-matches",
        type=int,
        default=DEFAULT_MAX_MATCHES,
        help="cap of /match calls per photo; the server allows "
        "B2B_MATCHES_PER_RECOGNITION per token (default: %(default)s)",
    )
    parser.add_argument("--limit", type=int, default=0, help="only the first N photos")
    parser.add_argument(
        "--pause", type=float, default=0.0, help="seconds to sleep after each /match"
    )
    parser.add_argument(
        "--timeout", type=float, default=90.0, help="per-call timeout in seconds"
    )
    parser.add_argument(
        "--max-retries",
        type=int,
        default=3,
        help="retries of a 429 rate_limited after its retry_after (default: %(default)s)",
    )
    parser.add_argument(
        "--no-product-images",
        action="store_true",
        help="do not load catalog product images in review.html",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="check the photos, sidecars, key and API URL; make no HTTP calls",
    )
    parser.add_argument(
        "--tally",
        type=Path,
        default=None,
        metavar="CSV",
        help="count the verdicts in a filled-in review.csv or judgements.csv and exit",
    )
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    if args.tally:
        return tally(args.tally)
    if not 1 <= args.max_matches <= MAX_ITEMS_PER_RECOGNITION:
        print("error: --max-matches must be 1..6", file=sys.stderr)
        return 1

    # Check everything before stopping, so one run lists every setup problem.
    problems: List[str] = []
    base_url, photos, key, key_prefix, key_source = "", [], "", "", ""
    try:
        base_url = check_api_url(args.api, args.allow_remote)
    except EvalError as exc:
        problems.append(str(exc))
    try:
        photos = discover_photos(args.photos.expanduser())
        if args.limit > 0:
            photos = photos[: args.limit]
    except EvalError as exc:
        problems.append(
            f"{exc} (create it, gitignored, and put the golden photos there, "
            "or pass --photos)"
        )
    try:
        key, key_prefix, key_source = load_widget_key(args.keys_file.expanduser())
    except EvalError as exc:
        problems.append(str(exc))
    if problems:
        for line in problems:
            print(f"error: {line}", file=sys.stderr)
        return 1

    print(f"api: {base_url}")
    print(f"widget key: {key_prefix} (from {key_source})")
    print(f"photos: {len(photos)} in {args.photos}")
    for p in photos:
        flags = "; ".join(p.problems)
        extra = []
        if p.sidecar.get("request_text"):
            extra.append("request")
        if p.sidecar.get("items"):
            extra.append(f"items={p.sidecar['items']}")
        print(
            f"  {p.path.name}  {p.size / 1024:.0f} KB {p.content_type}"
            + (f"  [{', '.join(extra)}]" if extra else "")
            + (f"  !! {flags}" if flags else "")
        )
    sendable = [p for p in photos if not _blocking(p)]
    if not sendable:
        print("error: no usable photos", file=sys.stderr)
        return 1
    if len(sendable) < 20:
        print(f"note: gate G2-3 needs 20 photos; {len(sendable)} usable")

    run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out_dir = (args.out or PRIVATE_DIR / f"eval-{run_id}").expanduser()
    if args.dry_run:
        parent = out_dir if out_dir.exists() else out_dir.parent
        while not parent.exists():
            parent = parent.parent
        writable = os.access(parent, os.W_OK)
        print(f"output: {out_dir} ({'writable' if writable else 'NOT writable'})")
        bad = len(photos) - len(sendable)
        print(
            f"dry run: {len(sendable)} photo(s) ready"
            + (f", {bad} would be skipped" if bad else "")
            + "; no HTTP calls made"
        )
        return 0 if writable else 1

    client = WidgetClient(base_url, args.timeout, args.max_retries)
    calls: List[Call] = []
    results: List[Dict[str, Any]] = []
    try:
        for n, photo in enumerate(sendable, start=1):
            print(f"[{n}/{len(sendable)}] {photo.path.name}", flush=True)
            result = run_photo(client, photo, key, args, calls)
            results.append(result)
            looks = ", ".join(
                f"{lk['item_id']}:{lk['error_code'] or lk['empty_reason'] or len(lk['products'])}"
                for lk in result["looks"]
            )
            print(
                f"    items={len(result['items'])} looks=[{looks}]"
                + (f" error={result['error']}" if result["error"] else ""),
                flush=True,
            )
    except KeyboardInterrupt:
        print("interrupted; writing what was collected", file=sys.stderr)
    finally:
        client.close()
        key = ""

    meta = {
        "api": base_url,
        "key": key_prefix,
        "photos": len(results),
        "items_mode": args.items,
        "language": args.language or "(brand default)",
        "started": run_id,
    }
    written = write_outputs(
        out_dir, run_id, meta, sendable, results, calls, not args.no_product_images
    )
    stats, errors = written["stats"], written["errors"]

    looks = [lk for r in results for lk in r["looks"]]
    print()
    print(
        f"photos: {len(results)}  with items: {sum(1 for r in results if r['items'])}"
    )
    print(
        f"looks: {len(looks)}  with products: "
        f"{sum(1 for lk in looks if lk['products'])}  empty: "
        f"{sum(1 for lk in looks if lk['empty_reason'])}  errors: "
        f"{sum(1 for lk in looks if lk['error_code'])}"
    )
    for kind, s in stats.items():
        line = (
            f"{kind:>9}: {s['ok']}/{s['calls']} ok  p50 {_fmt(s['p50_ms'])}  "
            f"p95 {_fmt(s['p95_ms'])}  max {_fmt(s['max_ms'])}"
        )
        if kind in ("recognize", "match") and s["p95_ms"] is not None:
            within = s["p95_ms"] <= GATE_P95_SECONDS * 1000
            line += f"  G2-2 p95<=8s: {'PASS' if within else 'FAIL'}"
        print(line)
    if errors:
        print("errors: " + ", ".join(f"{k} x{v}" for k, v in errors.items()))
    print("cache tokens: not in responses; see server log 'b2b_ai ... usage'")
    print(f"review sheet: {out_dir / 'review.html'}")
    print(f"then: python scripts/b2b/eval_look.py --tally {out_dir / 'review.csv'}")
    failed = any(
        c.error_code for c in calls if c.kind in ("session", "recognize", "match")
    )
    return 2 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
