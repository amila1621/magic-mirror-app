"""
Anthropic SDK regression suite.

Pins the contract between our code and the Anthropic Messages API: the kwargs
we send to ``client.messages.create`` and how we turn responses and errors into
our own outputs. The SDK client is replaced by tests/fakes/anthropic_fake.py
(plain objects), so these tests must stay green across SDK upgrades.

Run from backend-python/:  .venv/bin/pytest tests/test_sdk_regression.py
"""

import asyncio
import base64
import io
import json
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import get_settings
from app.services import ai_analysis_service, chat_service
from app.services.ai_analysis_service import AIAnalysisService
from app.services.chat_service import ChatService, _build_maya_system_prompt
from tests.fakes.anthropic_fake import (
    FakeAnthropicClient,
    FakeAnthropicFactory,
    api_status_error,
    make_response,
    status_error,
    text_block,
)

settings = get_settings()

HAIKU = "claude-haiku-4-5-20251001"

ANALYSIS_JSON = {
    "outfit_detected": True,
    "overall_impression": {
        "text": "Clean and relaxed.",
        "tone": ["cool", "relaxed", "clean"],
        "vibe_score": 7.8,
    },
    "style_breakdown": {"primary_category": "Casual"},
    "color_analysis": {"palette": {"colors": [{"name": "Navy", "hex": "#000080"}]}},
    "fit_proportion": {"silhouette": "loose on top and slim below"},
    "suggestions": [
        {"category": "accessories", "priority": "high", "suggestion": "Add a watch."}
    ],
    "garments": [
        {
            "type": "white t-shirt",
            "category": "tops",
            "color": "white",
            "color_hex": "#FFFFFF",
            "pattern": "solid",
            "material_estimate": "cotton",
            "formality": "casual",
            "fit_style": "oversized",
        },
        # Legacy field names must still map onto the wardrobe item schema
        {"item_type": "jeans", "item_category": "bottoms", "primary_color": "blue"},
    ],
}

QUICK_SCORE_JSON = {
    "outfit_detected": True,
    "scores": {
        "overall": {"value": 7.5, "percentile": 68},
        "color_harmony": {"value": 7.8},
        "style_cohesion": {"value": 7.2},
        "fit_proportion": {"value": 7.6},
    },
    "detected_items": [
        {
            "category": "top",
            "type": "white linen shirt",
            "color": "off-white",
            "color_hex": "#F5F0E8",
            "confidence": 0.95,
        },
        {
            "category": "bottom",
            "type": "wide-leg trousers",
            "color": "cobalt blue",
            "color_hex": "#1B4B8A",
            "confidence": 0.91,
        },
    ],
    "quick_insights": ["one", "two", "three", "four"],
}


# --- helpers & fixtures --------------------------------------------------------


def _jpeg_bytes(size=(64, 96), color=(90, 30, 120)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, "JPEG")
    return buf.getvalue()


def _assert_jpeg_base64(data: str):
    raw = base64.b64decode(data, validate=True)
    assert Image.open(io.BytesIO(raw)).format == "JPEG"


def _assert_vision_messages(kwargs, prompt_contains: str):
    """One user turn: [text prompt, base64 JPEG image] in that order."""
    messages = kwargs["messages"]
    assert isinstance(messages, list) and len(messages) == 1
    assert messages[0]["role"] == "user"
    content = messages[0]["content"]
    assert [b["type"] for b in content] == ["text", "image"]
    assert prompt_contains in content[0]["text"]
    source = content[1]["source"]
    assert source["type"] == "base64"
    assert source["media_type"] == "image/jpeg"
    _assert_jpeg_base64(source["data"])


@pytest.fixture
def fake_claude(monkeypatch):
    """Replace AsyncAnthropic in both services with one shared fake client."""
    client = FakeAnthropicClient()
    factory = FakeAnthropicFactory(client)
    monkeypatch.setattr(ai_analysis_service, "AsyncAnthropic", factory)
    monkeypatch.setattr(chat_service, "AsyncAnthropic", factory)
    client.factory = factory
    return client


@pytest.fixture
def sleeps(monkeypatch):
    """Make retry back-off instant in ai_analysis_service; record the delays."""
    recorded = []

    async def fake_sleep(delay, *args, **kwargs):
        recorded.append(delay)

    proxy = SimpleNamespace(
        **{k: getattr(asyncio, k) for k in dir(asyncio) if not k.startswith("__")}
    )
    proxy.sleep = fake_sleep
    monkeypatch.setattr(ai_analysis_service, "asyncio", proxy)
    return recorded


@pytest.fixture
def memory_cache(monkeypatch):
    """In-memory stand-in for the Redis cache used by analyze_outfit."""
    store = {}

    async def get(key):
        return store.get(key)

    async def set_(key, value, ttl=None, **kwargs):
        store[key] = value
        return True

    monkeypatch.setattr(ai_analysis_service.cache_service, "get", get)
    monkeypatch.setattr(ai_analysis_service.cache_service, "set", set_)
    return store


@pytest.fixture
def no_microservice(monkeypatch):
    """The fashion microservice fallback is unreachable."""
    calls = []

    async def unreachable(self, endpoint, image_data, options=None):
        calls.append(endpoint)
        raise HTTPException(status_code=503, detail="microservice not reachable")

    monkeypatch.setattr(AIAnalysisService, "_call_fashion_microservice", unreachable)
    return calls


@pytest.fixture
def analysis_env(fake_claude, sleeps, memory_cache, no_microservice):
    return SimpleNamespace(
        claude=fake_claude,
        sleeps=sleeps,
        cache=memory_cache,
        microservice_calls=no_microservice,
    )


def run(coro):
    return asyncio.run(coro)


# --- client construction -------------------------------------------------------


def test_services_build_their_client_with_the_configured_api_key(fake_claude):
    AIAnalysisService()
    ChatService()
    assert fake_claude.factory.constructed_with == [
        {"api_key": settings.CLAUDE_API_KEY},
        {"api_key": settings.CLAUDE_API_KEY},
    ]


# --- outfit analysis (_make_claude_request + _parse_claude_response) ------------


def test_outfit_analysis_sends_prompt_and_jpeg_image_and_parses_json(analysis_env):
    claude = analysis_env.claude
    claude.queue(
        make_response(
            "Here you go:\n```json\n" + json.dumps(ANALYSIS_JSON) + "\n```",
            cache_read_input_tokens=5,
        )
    )

    result = run(AIAnalysisService().analyze_outfit(_jpeg_bytes(), language="en"))

    # our output
    assert result["success"] is True
    analysis = result["analysis"]
    assert analysis["overall_impression"]["vibe_score"] == 7.8
    # fit_proportion gaps are filled locally from the silhouette text
    fit = analysis["fit_proportion"]
    assert fit["top_descriptor"] == "loose" and fit["top_volume"] == 0.78
    assert fit["bottom_descriptor"] == "slim" and fit["bottom_volume"] == 0.38
    assert [i["type"] for i in result["wardrobe_items"]] == ["white t-shirt", "jeans"]
    assert result["wardrobe_items"][1]["category"] == "bottoms"
    assert result["wardrobe_items"][1]["color"] == "blue"
    assert len(result["image_hash"]) == 16
    assert isinstance(result["confidence_score"], float)

    # what we sent
    assert len(claude.calls) == 1
    kwargs = claude.calls[0]
    assert kwargs["model"] == settings.CLAUDE_MODEL
    assert kwargs["max_tokens"] == 4096
    assert "system" not in kwargs
    _assert_vision_messages(kwargs, "Return ONLY a single valid JSON object")
    # cached for the next identical upload
    assert len(analysis_env.cache) == 1


def test_outfit_analysis_includes_language_and_preferences_in_prompt(analysis_env):
    analysis_env.claude.queue(json.dumps(ANALYSIS_JSON))
    prefs = {"preferred_styles": ["minimal"], "favorite_colors": ["navy"]}

    run(AIAnalysisService().analyze_outfit(_jpeg_bytes(), prefs, language="fi"))

    prompt = analysis_env.claude.calls[0]["messages"][0]["content"][0]["text"]
    assert "User style preferences: minimal" in prompt
    assert "Preferred colors: navy" in prompt
    assert "Finnish (suomi)" in prompt


def test_outfit_analysis_cache_hit_skips_claude(analysis_env):
    analysis_env.claude.queue(json.dumps(ANALYSIS_JSON))
    service = AIAnalysisService()
    image = _jpeg_bytes()

    first = run(service.analyze_outfit(image))
    second = run(service.analyze_outfit(image))

    assert second == first
    assert len(analysis_env.claude.calls) == 1


def test_outfit_analysis_cache_is_not_shared_across_preferences(analysis_env):
    analysis_env.claude.queue(json.dumps(ANALYSIS_JSON))
    analysis_env.claude.queue(json.dumps(ANALYSIS_JSON))
    service = AIAnalysisService()
    image = _jpeg_bytes()
    prefs_a = {"preferred_styles": ["minimal"], "favorite_colors": ["navy"]}
    prefs_b = {"preferred_styles": ["boho"], "favorite_colors": ["rust"]}

    run(service.analyze_outfit(image, prefs_a))
    run(service.analyze_outfit(image, prefs_b))
    # same preferences in a different key order still hit the cache
    run(service.analyze_outfit(image, dict(reversed(list(prefs_a.items())))))

    assert len(analysis_env.claude.calls) == 2
    assert "boho" in analysis_env.claude.calls[1]["messages"][0]["content"][0]["text"]
    assert len(analysis_env.cache) == 2


def test_outfit_analysis_reports_validation_error_when_no_outfit(analysis_env):
    analysis_env.claude.queue(json.dumps({"outfit_detected": False}))

    result = run(AIAnalysisService().analyze_outfit(_jpeg_bytes()))

    assert result == {
        "success": False,
        "error": "validation_error",
        "message": "No outfit detected in image",
    }
    assert analysis_env.cache == {}


def test_outfit_analysis_reports_validation_error_on_unparseable_reply(analysis_env):
    analysis_env.claude.queue("Sorry, I can't help with that.")

    result = run(AIAnalysisService().analyze_outfit(_jpeg_bytes()))

    assert result["success"] is False and result["error"] == "validation_error"


@pytest.mark.parametrize(
    "reply,expected",
    [
        ('{"outfit_detected": true, "a": 1}', {"outfit_detected": True, "a": 1}),
        (
            'prose before ```json\n{"outfit_detected": true}\n``` prose after',
            {"outfit_detected": True},
        ),
    ],
)
def test_parse_claude_response_extracts_the_outer_json_object(
    fake_claude, reply, expected
):
    assert AIAnalysisService()._parse_claude_response(reply) == expected


@pytest.mark.parametrize(
    "reply,message",
    [
        ("no json here", "No JSON found in response"),
        ('{"outfit_detected": true,,}', "Invalid response format from AI service"),
        ('{"outfit_detected": false}', "No outfit detected in image"),
    ],
)
def test_parse_claude_response_raises_value_error_on_bad_reply(
    fake_claude, reply, message
):
    with pytest.raises(ValueError, match=message):
        AIAnalysisService()._parse_claude_response(reply)


def test_make_claude_request_returns_text_of_first_block(analysis_env):
    analysis_env.claude.queue(
        make_response([text_block("first"), text_block("second")])
    )

    text = run(AIAnalysisService()._make_claude_request("b64", "prompt"))

    assert text == "first"
    kwargs = analysis_env.claude.calls[0]
    # defaults when the caller passes no model / max_tokens
    assert kwargs["model"] == settings.CLAUDE_MODEL
    assert kwargs["max_tokens"] == 2000
    assert kwargs["messages"][0]["content"][1]["source"]["data"] == "b64"


# --- retry and 503 mapping in _make_claude_request -----------------------------


@pytest.mark.parametrize("make_error", [status_error, api_status_error])
def test_overloaded_claude_is_retried_four_times_then_maps_to_503(
    analysis_env, make_error
):
    analysis_env.claude.queue(*[make_error(529, "Overloaded") for _ in range(4)])

    with pytest.raises(HTTPException) as exc:
        run(AIAnalysisService().analyze_outfit(_jpeg_bytes()))

    assert exc.value.status_code == 503
    assert "temporarily unavailable" in exc.value.detail
    assert len(analysis_env.claude.calls) == 4
    # 0.5s pre-request pacing, then exponential back-off between attempts
    assert analysis_env.sleeps == [0.5, 1, 2, 4]


@pytest.mark.parametrize("make_error", [status_error, api_status_error])
def test_rate_limited_claude_recovers_on_retry(analysis_env, make_error):
    analysis_env.claude.queue(make_error(429), json.dumps(ANALYSIS_JSON))

    result = run(AIAnalysisService().analyze_outfit(_jpeg_bytes()))

    assert result["success"] is True
    assert len(analysis_env.claude.calls) == 2
    assert analysis_env.claude.calls[0] == analysis_env.claude.calls[1]


@pytest.mark.parametrize("make_error", [status_error, api_status_error])
def test_rejected_api_key_maps_to_503_without_retry(analysis_env, make_error):
    analysis_env.claude.queue(make_error(401, "invalid x-api-key"))

    with pytest.raises(HTTPException) as exc:
        run(AIAnalysisService().analyze_outfit(_jpeg_bytes()))

    assert exc.value.status_code == 503
    assert exc.value.detail == "AI analysis service authentication error."
    assert len(analysis_env.claude.calls) == 1


@pytest.mark.parametrize("make_error", [status_error, api_status_error])
def test_low_credit_balance_maps_to_503_without_retry(analysis_env, make_error):
    analysis_env.claude.queue(
        make_error(400, "Your credit balance is too low to access the API")
    )

    with pytest.raises(HTTPException) as exc:
        run(AIAnalysisService().analyze_outfit(_jpeg_bytes()))

    assert exc.value.status_code == 503
    assert "insufficient credits" in exc.value.detail
    assert len(analysis_env.claude.calls) == 1


def test_connection_errors_without_status_are_retried_then_map_to_503(
    analysis_env,
):
    analysis_env.claude.queue(*[ConnectionError("boom") for _ in range(4)])

    with pytest.raises(HTTPException) as exc:
        run(AIAnalysisService()._make_claude_request("b64", "prompt"))

    assert exc.value.status_code == 503
    assert len(analysis_env.claude.calls) == 4


def test_detailed_analysis_turns_claude_503_into_500_when_microservice_is_down(
    analysis_env,
):
    # Characterises current behaviour: the 503 from _make_claude_request is
    # swallowed by the microservice fallback and re-raised as a 500.
    analysis_env.claude.queue(*[status_error(529) for _ in range(4)])

    with pytest.raises(HTTPException) as exc:
        run(AIAnalysisService().detailed_analysis_with_claude(_jpeg_bytes(), {}))

    assert exc.value.status_code == 500
    assert analysis_env.microservice_calls == ["/api/v1/analyze/detailed"]


def test_detailed_analysis_exposes_claude_json_under_analysis(analysis_env):
    analysis_env.claude.queue(json.dumps(ANALYSIS_JSON))

    result = run(AIAnalysisService().detailed_analysis_with_claude(_jpeg_bytes(), {}))

    assert result["processing_model"] == "Claude Anthropic"
    assert result["analysis_type"] == "detailed"
    assert result["analysis"]["style_breakdown"]["primary_category"] == "Casual"
    assert len(result["wardrobe_items"]) == 2
    assert analysis_env.microservice_calls == []


# --- quick score (detected_items) -------------------------------------------------


def test_quick_score_uses_haiku_and_returns_detected_items(analysis_env):
    analysis_env.claude.queue(json.dumps(QUICK_SCORE_JSON))

    result = run(AIAnalysisService().quick_score(_jpeg_bytes(), {}, language="en"))

    assert result["scores"]["overall"] == {"value": 7.5, "percentile": 68}
    assert [i["type"] for i in result["detected_items"]] == [
        "white linen shirt",
        "wide-leg trousers",
    ]
    assert result["detected_items"][0]["color_hex"] == "#F5F0E8"
    assert len(result["quick_insights"]) == 4

    kwargs = analysis_env.claude.calls[0]
    assert kwargs["model"] == HAIKU
    assert kwargs["max_tokens"] == 900
    assert "system" not in kwargs
    _assert_vision_messages(kwargs, '"detected_items"')
    assert analysis_env.microservice_calls == []


def test_quick_score_no_outfit_falls_back_and_maps_to_503(analysis_env):
    analysis_env.claude.queue(json.dumps({"outfit_detected": False}))

    with pytest.raises(HTTPException) as exc:
        run(AIAnalysisService().quick_score(_jpeg_bytes(), {}))

    assert exc.value.status_code == 503
    assert exc.value.detail == "Quick score service temporarily unavailable"
    assert analysis_env.microservice_calls == ["/api/v1/analyze"]


def test_quick_score_claude_outage_falls_back_and_maps_to_503(analysis_env):
    analysis_env.claude.queue(*[api_status_error(529) for _ in range(4)])

    with pytest.raises(HTTPException) as exc:
        run(AIAnalysisService().quick_score(_jpeg_bytes(), {}))

    assert exc.value.status_code == 503
    assert len(analysis_env.claude.calls) == 4
    assert len(analysis_env.microservice_calls) == 1


# --- style search (vision, Haiku) -------------------------------------------------


def test_style_search_uses_haiku_vision_request(analysis_env):
    payload = {
        "outfit_detected": True,
        "style_tags": ["minimal"],
        "similar_styles": [{"style_id": "style_1"}],
        "style_categories": {"style_confidence": 0.9},
    }
    analysis_env.claude.queue(json.dumps(payload))

    result = run(
        AIAnalysisService().style_search_with_fashionclip(
            _jpeg_bytes(), {"max_results": 3}
        )
    )

    assert result["similar_styles"] == [{"style_id": "style_1"}]
    assert result["search_metadata"]["confidence_score"] == 0.9
    kwargs = analysis_env.claude.calls[0]
    assert kwargs["model"] == HAIKU and kwargs["max_tokens"] == 2000
    _assert_vision_messages(kwargs, "identify 3 similar styles")


# --- _make_claude_text_request ---------------------------------------------------


def test_text_request_sends_text_only_block_and_strips_reply(analysis_env):
    analysis_env.claude.queue("  a tip  \n")

    text = run(AIAnalysisService()._make_claude_text_request("say hi"))

    assert text == "a tip"
    kwargs = analysis_env.claude.calls[0]
    assert kwargs["model"] == HAIKU
    assert kwargs["max_tokens"] == 300
    assert "system" not in kwargs
    assert kwargs["messages"] == [
        {"role": "user", "content": [{"type": "text", "text": "say hi"}]}
    ]


def test_text_request_honours_model_and_max_tokens(analysis_env):
    analysis_env.claude.queue("ok")

    run(
        AIAnalysisService()._make_claude_text_request(
            "p", model="claude-other", max_tokens=12
        )
    )

    kwargs = analysis_env.claude.calls[0]
    assert kwargs["model"] == "claude-other" and kwargs["max_tokens"] == 12


def test_text_request_gives_up_after_four_rate_limits(analysis_env):
    # isinstance(e, anthropic.RateLimitError) is checked, so this needs the SDK class
    analysis_env.claude.queue(*[api_status_error(429) for _ in range(4)])

    with pytest.raises(Exception, match="failed after 4 attempts: rate_limited"):
        run(AIAnalysisService()._make_claude_text_request("p"))

    assert len(analysis_env.claude.calls) == 4
    assert analysis_env.sleeps == [2, 3, 5, 9]


def test_text_request_retries_overloaded_then_succeeds(analysis_env):
    analysis_env.claude.queue(api_status_error(529), "recovered")

    text = run(AIAnalysisService()._make_claude_text_request("p"))

    assert text == "recovered"
    assert analysis_env.sleeps == [2]


def test_text_request_reraises_other_errors_after_four_attempts(analysis_env):
    errors = [RuntimeError(f"boom {i}") for i in range(4)]
    analysis_env.claude.queue(*errors)

    with pytest.raises(RuntimeError, match="boom 3"):
        run(AIAnalysisService()._make_claude_text_request("p"))

    assert analysis_env.sleeps == [1, 1, 1]


def test_share_caption_uses_text_request_with_outfit_data(analysis_env):
    analysis_env.claude.queue("✨ Outfit rated 8/10\n\nNice.\n\n#OOTD")

    caption = run(
        AIAnalysisService().generate_share_caption(
            {"score": 8, "style_category": "Casual"}
        )
    )

    assert caption.startswith("✨ Outfit rated 8/10")
    kwargs = analysis_env.claude.calls[0]
    assert kwargs["model"] == HAIKU and kwargs["max_tokens"] == 300
    assert [b["type"] for b in kwargs["messages"][0]["content"]] == ["text"]


# --- weekly report Haiku tip (app/api/routes/users.py) ----------------------------


class _FakeResult:
    def __init__(self, rows):
        self._rows = rows

    def scalars(self):
        return self

    def all(self):
        return self._rows


class _FakeDB:
    def __init__(self, rows):
        self.rows = rows

    async def execute(self, statement):
        return _FakeResult(self.rows)


def _weekly_report_client(rows):
    from app.api.dependencies.auth import get_current_user
    from app.api.routes import users
    from app.core.database import get_db
    from app.core.limiter import limiter

    app = FastAPI()
    app.state.limiter = limiter
    app.include_router(users.router, prefix="/api/v1/users")
    user = SimpleNamespace(id=7, current_streak=4)
    app.dependency_overrides[get_current_user] = lambda: user

    async def fake_db():
        yield _FakeDB(rows)

    app.dependency_overrides[get_db] = fake_db
    return TestClient(app)


WEEKLY_OUTFITS = [
    SimpleNamespace(
        id=1,
        quick_score_results={"overall_score": 6.0},
        insights={"colors": {"primary": "navy"}},
    ),
    SimpleNamespace(
        id=2,
        quick_score_results={"overall_score": 8.0},
        insights={"colors": {"primary": "navy"}},
    ),
]


def test_weekly_report_tip_uses_haiku_text_request(analysis_env, no_rate_limit):
    analysis_env.claude.queue("  Wear navy with white sneakers.  ")
    client = _weekly_report_client(WEEKLY_OUTFITS)

    response = client.get("/api/v1/users/weekly-report")

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["weekly_tip"] == "Wear navy with white sneakers."
    assert body["best_outfit_id"] == 2 and body["average_score"] == 7.0
    kwargs = analysis_env.claude.calls[0]
    assert kwargs["model"] == HAIKU
    assert kwargs["max_tokens"] == 60
    content = kwargs["messages"][0]["content"]
    assert [b["type"] for b in content] == ["text"]
    assert "User analysed 2 outfits this week" in content[0]["text"]
    assert "Most worn color: navy" in content[0]["text"]


def test_weekly_report_falls_back_to_static_tip_when_claude_fails(
    analysis_env, no_rate_limit
):
    analysis_env.claude.queue(*[RuntimeError("down") for _ in range(4)])
    client = _weekly_report_client(WEEKLY_OUTFITS)

    response = client.get("/api/v1/users/weekly-report")

    assert response.status_code == 200, response.text
    assert response.json()["weekly_tip"].startswith("Try mixing your most successful")


# --- chat (system prompt + image block) -----------------------------------------


def _chat_args(**overrides):
    args = dict(
        outfit_id=None,
        message="What shoes go with this?",
        conversation_history=[],
        outfit_data=None,
        image_base64=None,
        db=None,
        current_user=SimpleNamespace(id=7),
        language="en",
    )
    args.update(overrides)
    return args


def _image_b64(data_uri=False) -> str:
    b64 = base64.b64encode(_jpeg_bytes((2000, 1500))).decode()
    return f"data:image/jpeg;base64,{b64}" if data_uri else b64


def test_chat_with_photo_sends_system_prompt_and_image_in_first_user_turn(
    fake_claude,
):
    fake_claude.queue(
        "Try white sneakers.", '["Why white?", "Other colors?", "Socks?"]'
    )
    history = [
        {"role": "assistant", "content": "Welcome! I'm Mirror."},  # dropped
        {"role": "user", "content": "Rate my outfit"},
        {"role": "assistant", "content": [{"type": "text", "text": "Looks good."}]},
        {"role": "system", "content": "ignored"},
    ]

    result = run(
        ChatService().discuss_outfit(
            **_chat_args(conversation_history=history, image_base64=_image_b64(True))
        )
    )

    assert result == {
        "success": True,
        "response": "Try white sneakers.",
        "suggestions": ["Why white?", "Other colors?", "Socks?"],
    }
    assert len(fake_claude.calls) == 2
    chat = fake_claude.calls[0]
    assert chat["model"] == settings.CLAUDE_MODEL
    assert chat["max_tokens"] == 300
    assert chat["system"] == _build_maya_system_prompt("en")
    messages = chat["messages"]
    assert [m["role"] for m in messages] == ["user", "assistant", "user"]
    first = messages[0]["content"]
    assert [b["type"] for b in first] == ["image", "text"]
    assert first[0]["source"]["type"] == "base64"
    assert first[0]["source"]["media_type"] == "image/jpeg"
    _assert_jpeg_base64(first[0]["source"]["data"])
    # the photo is re-encoded and downscaled before it reaches Claude
    sent = Image.open(io.BytesIO(base64.b64decode(first[0]["source"]["data"])))
    assert max(sent.size) <= 1200
    assert first[1] == {"type": "text", "text": "Rate my outfit"}
    assert messages[1] == {"role": "assistant", "content": "Looks good."}
    assert messages[2] == {"role": "user", "content": "What shoes go with this?"}

    follow_up = fake_claude.calls[1]
    assert follow_up["model"] == settings.CLAUDE_MODEL
    assert follow_up["max_tokens"] == 80
    assert "system" not in follow_up
    assert follow_up["messages"][0]["role"] == "user"
    assert isinstance(follow_up["messages"][0]["content"], str)
    assert "Try white sneakers." in follow_up["messages"][0]["content"]


def test_chat_first_message_with_photo_attaches_image_to_that_message(fake_claude):
    fake_claude.queue("Nice.", "not json")

    result = run(ChatService().discuss_outfit(**_chat_args(image_base64=_image_b64())))

    assert result["success"] is True
    # unparseable follow-ups fall back to the default chips
    assert result["suggestions"] == [
        "Tell me more about this",
        "What else would you change?",
        "How can I improve this look?",
    ]
    messages = fake_claude.calls[0]["messages"]
    assert len(messages) == 1
    assert [b["type"] for b in messages[0]["content"]] == ["image", "text"]
    assert messages[0]["content"][1]["text"] == "What shoes go with this?"


def test_chat_without_photo_sends_plain_text_turns(fake_claude):
    fake_claude.queue("Sure.", '["a", "b", "c"]')

    run(ChatService().discuss_outfit(**_chat_args(language="fi")))

    chat = fake_claude.calls[0]
    assert chat["system"] == _build_maya_system_prompt("fi")
    assert chat["messages"] == [{"role": "user", "content": "What shoes go with this?"}]


def test_chat_rejects_invalid_photo_before_calling_claude(fake_claude):
    with pytest.raises(HTTPException) as exc:
        run(ChatService().discuss_outfit(**_chat_args(image_base64="not-base64!!")))

    assert exc.value.status_code == 400
    assert fake_claude.calls == []


@pytest.mark.parametrize("make_error", [status_error, api_status_error])
def test_chat_api_error_returns_unavailable_message(fake_claude, make_error):
    fake_claude.queue(make_error(529))

    result = run(ChatService().discuss_outfit(**_chat_args()))

    assert result == {
        "success": False,
        "message": "Mirror is unavailable right now. Please try again.",
    }


def test_chat_follow_up_failure_falls_back_to_default_chips(fake_claude):
    fake_claude.queue("Sure.", api_status_error(500))

    result = run(ChatService().discuss_outfit(**_chat_args()))

    assert result["success"] is True and result["response"] == "Sure."
    assert len(result["suggestions"]) == 3


class _OutfitDB:
    def __init__(self, outfit):
        self.outfit = outfit

    async def execute(self, statement):
        return SimpleNamespace(scalar_one_or_none=lambda: self.outfit)


def test_conversation_starter_sends_outfit_context_with_system_prompt(fake_claude):
    fake_claude.queue("Love the navy!")
    outfit = SimpleNamespace(
        occasion="business",
        insights={"colors": {"primary": "navy"}},
        detailed_analysis_results={},
    )

    result = run(
        ChatService().get_conversation_starter(
            "5", _OutfitDB(outfit), SimpleNamespace(id=7), language="en"
        )
    )

    assert result == {"success": True, "message": "Love the navy!"}
    kwargs = fake_claude.calls[0]
    assert kwargs["model"] == settings.CLAUDE_MODEL
    assert kwargs["max_tokens"] == 150
    assert kwargs["system"] == _build_maya_system_prompt("en")
    assert kwargs["messages"][0]["role"] == "user"
    assert "Primary color: navy" in kwargs["messages"][0]["content"]


def test_conversation_starter_falls_back_on_api_error(fake_claude):
    fake_claude.queue(api_status_error(529))
    outfit = SimpleNamespace(occasion=None, insights={}, detailed_analysis_results={})

    result = run(
        ChatService().get_conversation_starter(
            "5", _OutfitDB(outfit), SimpleNamespace(id=7)
        )
    )

    assert result["success"] is True
    assert result["message"].startswith("Hey! I'm Mirror")
