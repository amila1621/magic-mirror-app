"""
Mock FASHN API as an httpx transport (same approach as tests/test_virtual_tryon.py).

    transport = fashn_transport([{"status": "completed", "output": ["..."]}])
    FashnService(api_key="key", transport=transport)
"""

from __future__ import annotations

import json
from typing import Iterable, Optional

import httpx

PREDICTION_ID = "pred-123"


def fashn_transport(
    statuses: Iterable[dict],
    submit_status: int = 200,
    captured: Optional[dict] = None,
    prediction_id: str = PREDICTION_ID,
) -> httpx.MockTransport:
    """/v1/run returns an id; /v1/status/<id> returns ``statuses`` in order.

    The last status repeats once the list is exhausted. If ``captured`` is a
    dict, the submit request headers and JSON body are stored in it.
    """
    remaining = list(statuses)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/run":
            if captured is not None:
                captured["headers"] = dict(request.headers)
                captured["body"] = json.loads(request.content)
            if submit_status != 200:
                return httpx.Response(
                    submit_status,
                    json={"error": "UnauthorizedAccess", "message": "Invalid token"},
                )
            return httpx.Response(200, json={"id": prediction_id, "error": None})
        if request.url.path == f"/v1/status/{prediction_id}":
            payload = remaining.pop(0) if len(remaining) > 1 else remaining[0]
            return httpx.Response(200, json={"id": prediction_id, **payload})
        return httpx.Response(404)

    return httpx.MockTransport(handler)
