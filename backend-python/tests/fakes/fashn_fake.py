"""
Mock FASHN API as an httpx transport (same approach as tests/test_virtual_tryon.py).

    transport = fashn_transport([{"status": "completed", "output": ["..."]}])
    FashnService(api_key="key", transport=transport)

The fake is strict, like tests/fakes/anthropic_fake.py is for the SDK: a
request the real FASHN API (https://docs.fashn.ai/api-reference/tryon-v1-6)
would refuse is a test failure, not a quiet success. Every violation is
appended to ``transport.violations`` and raised as ``FashnContractError``.
Because ``brand_tryon_service`` turns any exception from FASHN into 503
tryon_unavailable, a test that expects 503 would not see the raise; check
``transport.violations`` (tests/b2b/test_tryon.py does, after every test).
"""

from __future__ import annotations

import json
from typing import Any, Dict, Iterable, List, Optional

import httpx

PREDICTION_ID = "pred-123"
BASE_PATH = "/v1"
MODEL_NAME = "tryon-v1.6"

# tryon-v1.6 inputs and their allowed values (None: any value of the type).
REQUIRED_INPUTS = frozenset({"model_image", "garment_image"})
INPUT_ENUMS: Dict[str, Optional[frozenset]] = {
    "model_image": None,
    "garment_image": None,
    "category": frozenset({"auto", "tops", "bottoms", "one-pieces"}),
    "segmentation_free": None,
    "moderation_level": frozenset({"conservative", "permissive", "none"}),
    "garment_photo_type": frozenset({"auto", "flat-lay", "model"}),
    "mode": frozenset({"performance", "balanced", "quality"}),
    "seed": None,
    "num_samples": frozenset({1, 2, 3, 4}),
    "output_format": frozenset({"png", "jpeg"}),
    "return_base64": None,
}
INPUT_TYPES: Dict[str, type] = {
    "model_image": str,
    "garment_image": str,
    "segmentation_free": bool,
    "seed": int,
    "return_base64": bool,
}
IMAGE_PREFIXES = ("data:image/", "https://", "http://")
STATUSES = frozenset({"starting", "in_queue", "processing", "completed", "failed"})


class FashnContractError(AssertionError):
    """The code under test sent a request the real FASHN API would refuse."""


def submit_violations(request: httpx.Request) -> List[str]:
    """Why the real /v1/run would refuse ``request`` (empty if it would not)."""
    problems: List[str] = []
    if request.method != "POST":
        problems.append(f"/run must be POST, got {request.method}")
    auth = request.headers.get("authorization", "")
    if not auth.startswith("Bearer ") or not auth[len("Bearer "):].strip():
        problems.append("missing 'Authorization: Bearer <key>'")
    if not request.headers.get("content-type", "").startswith("application/json"):
        problems.append("body must be application/json")
    try:
        body = json.loads(request.content)
    except ValueError:
        return problems + ["body is not JSON"]
    if not isinstance(body, dict):
        return problems + ["body must be a JSON object"]
    extra = sorted(set(body) - {"model_name", "inputs"})
    if extra:
        problems.append(f"unknown top-level keys {extra}")
    if body.get("model_name") != MODEL_NAME:
        problems.append(f"model_name must be {MODEL_NAME!r}, got {body.get('model_name')!r}")
    inputs = body.get("inputs")
    if not isinstance(inputs, dict):
        return problems + ["inputs must be an object"]
    missing = sorted(REQUIRED_INPUTS - set(inputs))
    if missing:
        problems.append(f"missing inputs {missing}")
    unknown = sorted(set(inputs) - set(INPUT_ENUMS))
    if unknown:
        problems.append(f"unknown inputs {unknown} (not in tryon-v1.6)")
    for key, value in inputs.items():
        allowed = INPUT_ENUMS.get(key)
        if allowed is not None and value not in allowed:
            problems.append(f"inputs.{key}={value!r} not in {sorted(map(str, allowed))}")
        wanted = INPUT_TYPES.get(key)
        if wanted is not None and type(value) is not wanted:
            problems.append(f"inputs.{key} must be {wanted.__name__}")
    for key in ("model_image", "garment_image"):
        value = inputs.get(key)
        if isinstance(value, str) and not value.startswith(IMAGE_PREFIXES):
            problems.append(f"inputs.{key} must be a URL or a data: URI")
    return problems


def fashn_transport(
    statuses: Iterable[dict],
    submit_status: int = 200,
    captured: Optional[dict] = None,
    prediction_id: str = PREDICTION_ID,
) -> httpx.MockTransport:
    """/v1/run returns an id; /v1/status/<id> returns ``statuses`` in order.

    The last status repeats once the list is exhausted. If ``captured`` is a
    dict, the submit request headers and JSON body are stored in it.
    ``transport.submits`` counts the accepted /v1/run calls and
    ``transport.violations`` lists every contract violation.
    """
    remaining = list(statuses)
    for scripted in remaining:
        if scripted.get("status") not in STATUSES:
            raise ValueError(f"fashn_transport: unknown status {scripted!r}")
    violations: List[str] = []
    seen: Dict[str, Any] = {"submitted": False}

    def violate(problems: List[str]) -> None:
        violations.extend(problems)
        raise FashnContractError("FASHN fake: " + "; ".join(problems))

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host != "api.fashn.ai" or request.url.scheme != "https":
            violate([f"request to {request.url.scheme}://{request.url.host}, not https://api.fashn.ai"])
        if request.url.path == f"{BASE_PATH}/run":
            problems = submit_violations(request)
            if problems:
                violate(problems)
            if captured is not None:
                captured["headers"] = dict(request.headers)
                captured["body"] = json.loads(request.content)
            seen["submitted"] = True
            transport.submits += 1  # type: ignore[attr-defined]
            if submit_status != 200:
                return httpx.Response(
                    submit_status,
                    json={"error": "UnauthorizedAccess", "message": "Invalid token"},
                )
            return httpx.Response(200, json={"id": prediction_id, "error": None})
        if request.url.path == f"{BASE_PATH}/status/{prediction_id}":
            if request.method != "GET":
                violate([f"/status must be GET, got {request.method}"])
            if not seen["submitted"]:
                violate(["/status polled before /run"])
            if not request.headers.get("authorization", "").startswith("Bearer "):
                violate(["missing 'Authorization: Bearer <key>' on /status"])
            payload = remaining.pop(0) if len(remaining) > 1 else remaining[0]
            return httpx.Response(200, json={"id": prediction_id, **payload})
        violate([f"unknown FASHN endpoint {request.method} {request.url.path}"])
        return httpx.Response(404)  # unreachable

    transport = httpx.MockTransport(handler)
    transport.violations = violations  # type: ignore[attr-defined]
    transport.submits = 0  # type: ignore[attr-defined]  # accepted POST /v1/run
    return transport
