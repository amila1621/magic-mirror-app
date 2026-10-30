"""
A scripted fake Claude for end-to-end "Complete my look" tests.

One fake answers all three B2B calls, routed by the forced tool name, so the
real request building and output parsing in ``garment_recognition_service``
(``record_garments``), ``b2b_ai_client.extract_filters`` (``set_filters``)
and ``b2b_ai_client.rank_candidates`` (``pick_products``) all run:

- ``record_garments`` returns ``self.garments`` (raw tool items, including the
  internal ``confidence``).
- ``set_filters`` returns ``self.filters`` (raw tool input) or no tool output
  when it is None.
- ``pick_products`` parses the candidate lines it was sent (``p<n> | cat/sub
  | "name" | ...``), records them in ``self.candidates``, and picks every ref
  in the order given (the service caps and validates). With ``ranking="none"``
  it returns no picks, so the service takes its deterministic fallback.

``install(monkeypatch)`` makes it the module-level client of both services.
"""

import re
from typing import Any, Dict, List, Optional

from app.prompts.b2b import ranking as ranking_prompt
from app.prompts.b2b import recognition as recognition_prompt
from app.prompts.b2b.filters import FILTER_TOOL_NAME
from tests.fakes.anthropic_fake import make_response, tool_use_block

_CANDIDATE_LINE = re.compile(r'^(p\d+) \| (\w+)/([\w-]+) \| "([^"]*)"', re.M)


def garment_item(**overrides: Any) -> Dict[str, Any]:
    """A raw ``record_garments`` item as the model would send it."""
    item = {
        "label": "black jersey dress",
        "category": "dress",
        "sub_type": "midi_dress",
        "main_colour": "black",
        "colour_families": ["black"],
        "pattern": "solid",
        "pattern_scale": "none",
        "formality": 3,
        "seasons": ["all"],
        "audience": "women",
        "confidence": "high",
    }
    item.update(overrides)
    return item


class ScriptedClaude:
    def __init__(self) -> None:
        self.garments: List[Dict[str, Any]] = [garment_item()]
        self.filters: Optional[Dict[str, Any]] = None
        self.ranking = "all"  # "all": pick every ref in order; "none": no picks
        self.candidates: List[Dict[str, str]] = []
        self.calls: List[Dict[str, Any]] = []
        self.messages = self  # client.messages.create(...)

    # The API surface the services use.
    async def create(self, **kwargs: Any):
        self.calls.append(kwargs)
        tool = (kwargs.get("tool_choice") or {}).get("name")
        if tool == recognition_prompt.TOOL_NAME:
            return self._tool(tool, {"items": list(self.garments)})
        if tool == FILTER_TOOL_NAME:
            if self.filters is None:
                return make_response("no filters")
            return self._tool(tool, dict(self.filters))
        if tool == ranking_prompt.PICK_TOOL_NAME:
            return self._rank(kwargs)
        raise AssertionError(f"unexpected tool {tool!r}")

    def tools_called(self) -> List[str]:
        return [(c.get("tool_choice") or {}).get("name") for c in self.calls]

    def candidate_names(self) -> List[str]:
        return [c["name"] for c in self.candidates]

    @staticmethod
    def _tool(name: str, data: Dict[str, Any]):
        return make_response([tool_use_block(name, data)], stop_reason="tool_use")

    def _rank(self, kwargs: Dict[str, Any]):
        text = kwargs["messages"][0]["content"]
        self.candidates = [
            {"ref": ref, "category": cat, "sub_type": sub, "name": name}
            for ref, cat, sub, name in _CANDIDATE_LINE.findall(text)
        ]
        picks = []
        if self.ranking == "all":
            picks = [
                {"ref": c["ref"], "reason": f"Goes well ({c['category']})."}
                for c in self.candidates
            ]
        return self._tool(
            ranking_prompt.PICK_TOOL_NAME,
            {"look_note": "An easy look built around your piece.", "picks": picks},
        )

    def install(self, monkeypatch) -> "ScriptedClaude":
        from app.services import b2b_ai_client, garment_recognition_service

        monkeypatch.setattr(garment_recognition_service, "_client", self)
        monkeypatch.setattr(b2b_ai_client, "_client", self)
        monkeypatch.setattr(garment_recognition_service, "RETRY_DELAY_SECONDS", 0)
        return self
