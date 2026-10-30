"""The recognition token (B2B Implementation Plan, section 4.1 and section 8
"Recognition token").

Already covered elsewhere and not repeated here: session token vs recognition
token confusion, forging with the session secret, brand/session mismatch and
the 5 s leeway at -602/-610 s (test_session.py); tampering, expiry and reuse
through /match (test_styling_service.py, test_recognize_match_routes.py); six
long Sinhala/CJK labels (test_styling_service.py).

This file pins the exact claim set, the leeway boundary, the secret
separation from both directions, the 2 KB budget in every widget language,
and that a token minted from a real photo carries nothing image-derived.
"""

import base64
import hashlib
import json
import re
import time
import uuid
from io import BytesIO
from typing import Any, Dict

import jwt
import pytest
from PIL import Image

from app.b2b.look_types import Garment, garment_from_token_item
from app.core import b2b_tokens as t
from app.services import brand_styling_service as svc
from tests.b2b.conftest import B2B, TEST_RECOGNITION_SECRET, TEST_SESSION_SECRET, bearer
from tests.b2b.scripted_claude import ScriptedClaude, garment_item

SID = "a" * 32
BASE64_RUN = re.compile(r"[A-Za-z0-9+/=_-]{200,}")
PLAN_CLAIMS = {"typ", "bid", "sid", "jti", "iat", "exp", "lang", "items"}
WIDGET_LANGUAGES = ("en", "fi", "si", "fr", "es", "zh", "ja", "ko")
# 60-character labels (the recognition maximum) in each widget language.
_LABELS = {
    "en": "Oversized long-sleeve white linen button-down summer shirt wi",
    "fi": "Ylisuuri pitkähihainen valkoinen pellavapaita kesäksi, jossa",
    "si": "සුදු ලිනන් කමිසය දිගු අත් සහිත ගිම්හාන විලාසිතාව ඇඳුම් කට්ටල",
    "fr": "Chemise ample à manches longues en lin blanc pour l'été, col",
    "es": "Camisa holgada de manga larga de lino blanco para el verano c",
    "zh": "白色亚麻长袖衬衫夏季休闲款式宽松版型纯棉面料舒适透气百搭单品白色亚麻长袖衬衫夏季休闲款式宽松版型纯棉面",
    "ja": "白いリネンの長袖オーバーサイズシャツ、夏向けのゆったりしたシルエットでボタンダウンカラー付きの上品な一枚で",
    "ko": "여름용 흰색 린넨 긴팔 오버사이즈 셔츠 버튼다운 칼라가 있는 넉넉한 실루엣의 고급스러운 데일리 아이템입니다",
}
LONG_LABELS = {lang: label[:60] for lang, label in _LABELS.items()}


def decoded(token: str) -> Dict[str, Any]:
    return jwt.decode(token, options={"verify_signature": False})


def heavy_garment(label: str) -> Garment:
    """Every optional attribute filled at its longest value."""
    return Garment(
        label=label[:60],
        category="activewear",
        sub_type="sports_leggings",
        main_colour="light_blue",
        colour_families=("light_blue", "burgundy", "olive", "silver"),
        pattern="colour_block",
        pattern_scale="medium",
        formality=2,
        seasons=("spring", "summer", "autumn", "winter"),
        fabric="faux_leather",
        fit="oversized",
        audience="unisex",
        bbox=(0.1, 0.1, 0.2, 0.2),
        hex="#123456",
    )


# --- Claims -------------------------------------------------------------------


def test_claims_are_exactly_the_plan_set(b2b_settings):
    now = int(time.time())
    token, jti = t.encode_recognition_token(
        7, SID, "fi", [{"id": "i1", "cat": "top", "lbl": "paita"}], now=now
    )

    claims = decoded(token)

    assert set(claims) == PLAN_CLAIMS
    assert claims["typ"] == "b2b_recognition"
    assert claims["bid"] == 7 and claims["sid"] == SID
    assert claims["jti"] == jti and uuid.UUID(hex=jti).hex == jti
    assert claims["iat"] == now and claims["exp"] == now + 600
    assert claims["lang"] == "fi"
    assert jwt.get_unverified_header(token) == {"alg": "HS256", "typ": "JWT"}


def test_recognition_token_has_no_issuer_claim_unlike_the_session_token(
    b2b_settings,
):
    """Plan 4.1 lists no ``iss`` for the recognition token (the session token
    has ``iss="mm-b2b"``); ``typ`` and the separate secret tell them apart."""
    rec, _ = t.encode_recognition_token(1, SID, "en", [{"id": "i1"}])
    ses, _ = t.encode_session_token(SID, 1, "en")

    assert "iss" not in decoded(rec)
    assert decoded(ses)["iss"] == t.ISSUER
    assert decoded(rec)["typ"] != decoded(ses)["typ"]


def test_every_token_gets_a_fresh_jti(b2b_settings):
    jtis = {
        t.encode_recognition_token(1, SID, "en", [{"id": "i1"}])[1] for _ in range(50)
    }
    assert len(jtis) == 50


@pytest.mark.parametrize("missing", ["typ", "bid", "sid", "jti", "iat", "exp"])
def test_a_token_missing_a_required_claim_is_invalid(b2b_settings, missing):
    now = int(time.time())
    claims = {
        "typ": "b2b_recognition",
        "bid": 1,
        "sid": SID,
        "jti": "j" * 32,
        "iat": now,
        "exp": now + 600,
        "lang": "en",
        "items": [{"id": "i1"}],
    }
    del claims[missing]
    token = jwt.encode(claims, TEST_RECOGNITION_SECRET, algorithm="HS256")

    with pytest.raises(t.TokenInvalid):
        t.decode_recognition_token(token, brand_id=1, session_public_id=SID)


def test_items_must_be_a_list(b2b_settings):
    now = int(time.time())
    claims = {
        "typ": "b2b_recognition",
        "bid": 1,
        "sid": SID,
        "jti": "j" * 32,
        "iat": now,
        "exp": now + 600,
        "items": {"id": "i1"},
    }
    token = jwt.encode(claims, TEST_RECOGNITION_SECRET, algorithm="HS256")
    with pytest.raises(t.TokenInvalid):
        t.decode_recognition_token(token, brand_id=1, session_public_id=SID)


@pytest.mark.parametrize("alg", ["HS384", "HS512", "none"])
def test_only_hs256_is_accepted(b2b_settings, alg):
    now = int(time.time())
    claims = {
        "typ": "b2b_recognition",
        "bid": 1,
        "sid": SID,
        "jti": "j" * 32,
        "iat": now,
        "exp": now + 600,
        "items": [],
    }
    key = None if alg == "none" else TEST_RECOGNITION_SECRET
    token = jwt.encode(claims, key, algorithm=alg)
    with pytest.raises(t.TokenInvalid):
        t.decode_recognition_token(token, brand_id=1, session_public_id=SID)


def test_bid_must_match_exactly_not_by_string_equality(b2b_settings):
    token, _ = t.encode_recognition_token(1, SID, "en", [{"id": "i1"}])
    with pytest.raises(t.TokenMismatch):
        t.decode_recognition_token(token, brand_id="1", session_public_id=SID)


# --- Expiry leeway (5 s) ------------------------------------------------------


@pytest.mark.parametrize(
    "age, valid",
    [
        (599, True),
        (604, True),  # 4 s past exp: inside the leeway even if the clock ticks
        (607, False),  # 7 s past exp: outside it
        (3600, False),
    ],
)
def test_expiry_leeway_is_five_seconds(b2b_settings, age, valid):
    now = int(time.time())
    token, _ = t.encode_recognition_token(1, SID, "en", [{"id": "i1"}], now=now - age)
    if valid:
        assert t.decode_recognition_token(token, brand_id=1, session_public_id=SID)
    else:
        with pytest.raises(t.TokenExpired):
            t.decode_recognition_token(token, brand_id=1, session_public_id=SID)


def test_leeway_and_ttl_constants(b2b_settings):
    assert t.RECOGNITION_LEEWAY_SECONDS == 5
    assert int(b2b_settings.B2B_RECOGNITION_TTL_SECONDS) == 600


# --- Separate secret --------------------------------------------------------------


def test_signed_with_the_recognition_secret_not_the_session_secret(b2b_settings):
    token, _ = t.encode_recognition_token(1, SID, "en", [{"id": "i1"}])

    jwt.decode(token, TEST_RECOGNITION_SECRET, algorithms=["HS256"])
    with pytest.raises(jwt.InvalidSignatureError):
        jwt.decode(token, TEST_SESSION_SECRET, algorithms=["HS256"])


def test_rotating_the_session_secret_does_not_touch_recognition_tokens(
    b2b_settings, monkeypatch
):
    token, _ = t.encode_recognition_token(1, SID, "en", [{"id": "i1"}])
    monkeypatch.setattr(b2b_settings, "B2B_SESSION_SECRET", "rotated-" + "z" * 40)
    assert t.decode_recognition_token(token, brand_id=1, session_public_id=SID)


def test_rotating_the_recognition_secret_invalidates_recognition_tokens(
    b2b_settings, monkeypatch
):
    token, _ = t.encode_recognition_token(1, SID, "en", [{"id": "i1"}])
    monkeypatch.setattr(b2b_settings, "B2B_RECOGNITION_SECRET", "rotated-" + "z" * 40)
    with pytest.raises(t.TokenInvalid):
        t.decode_recognition_token(token, brand_id=1, session_public_id=SID)


def test_b2b_is_off_when_the_two_secrets_are_equal(b2b_settings, monkeypatch):
    monkeypatch.setattr(b2b_settings, "B2B_RECOGNITION_SECRET", TEST_SESSION_SECRET)
    assert not t.b2b_secrets_ok(b2b_settings)
    assert not t.b2b_available(b2b_settings)


def test_no_token_is_minted_without_a_recognition_secret(b2b_settings, monkeypatch):
    monkeypatch.setattr(b2b_settings, "B2B_RECOGNITION_SECRET", "")
    with pytest.raises(t.TokenConfigError):
        t.encode_recognition_token(1, SID, "en", [{"id": "i1"}])


# --- Size: at most 2 KB in every language -------------------------------------------


@pytest.mark.parametrize("lang", WIDGET_LANGUAGES)
def test_six_heavy_items_fit_2kb_in_every_widget_language(b2b_settings, lang):
    label = LONG_LABELS[lang]
    assert len(label) >= 50
    garments = [heavy_garment(label) for _ in range(6)]

    encoded = svc.encode_token_for(1, SID, lang, garments)

    assert encoded is not None
    token, _ = encoded
    assert len(token.encode("ascii")) <= t.MAX_RECOGNITION_TOKEN_BYTES
    items = t.decode_recognition_token(token, brand_id=1, session_public_id=SID).items
    assert [i["id"] for i in items] == [f"i{n}" for n in range(1, 7)]
    for raw in items:
        rebuilt = garment_from_token_item(raw)
        assert rebuilt is not None, raw
        assert rebuilt.category == "activewear" and rebuilt.label
        assert label.startswith(rebuilt.label)


@pytest.mark.parametrize("lang", WIDGET_LANGUAGES)
def test_one_ordinary_item_keeps_its_full_label(b2b_settings, lang):
    label = LONG_LABELS[lang]
    g = Garment(
        label=label,
        category="top",
        main_colour="white",
        pattern="solid",
        pattern_scale="none",
    )
    token, _ = svc.encode_token_for(1, SID, lang, [g])
    item = t.decode_recognition_token(token, brand_id=1, session_public_id=SID).items[0]
    assert item["lbl"] == label


def test_emoji_and_combining_labels_fit_and_stay_valid_text(b2b_settings):
    label = ("👩🏽‍💻 ශ්‍රී " * 10)[:60]
    token, _ = svc.encode_token_for(1, SID, "si", [heavy_garment(label)] * 6)
    assert len(token) <= t.MAX_RECOGNITION_TOKEN_BYTES
    for raw in decoded(token)["items"]:
        raw["lbl"].encode("utf-8")  # no lone surrogate
        assert garment_from_token_item(raw) is not None


def test_encoder_refuses_a_token_over_2kb(b2b_settings):
    items = [{"id": f"i{n}", "lbl": "x" * 400} for n in range(1, 7)]
    with pytest.raises(ValueError):
        t.encode_recognition_token(1, SID, "en", items)


# --- Nothing image-derived in the token -------------------------------------------


@pytest.mark.parametrize("key", ["bbox", "hex", "image", "img", "hash", "data"])
def test_encoder_refuses_item_keys_outside_the_short_key_set(b2b_settings, key):
    with pytest.raises(ValueError):
        t.encode_recognition_token(1, SID, "en", [{"id": "i1", key: "x"}])


def test_short_key_set_is_the_documented_one():
    assert t.RECOGNITION_ITEM_KEYS == {
        "id",
        "cat",
        "sub",
        "main",
        "fam",
        "pat",
        "ps",
        "fo",
        "sea",
        "fab",
        "fit",
        "aud",
        "lbl",
    }


@pytest.mark.asyncio
async def test_token_from_a_real_photo_holds_no_image_hash_bbox_or_hex(
    pg, api, make_brand, make_session, monkeypatch
):
    claude = ScriptedClaude().install(monkeypatch)
    claude.garments = [
        garment_item(hex="#1A2B3C", bbox=[0.11, 0.22, 0.33, 0.44]),
        garment_item(
            label="gold clutch",
            category="bag",
            sub_type="clutch",
            main_colour="gold",
            colour_families=["gold"],
            hex="#D4AF37",
            bbox=[0.5, 0.5, 0.2, 0.1],
        ),
    ]
    brand = await make_brand()
    created = await make_session(brand)
    buffer = BytesIO()
    Image.frombytes("RGB", (128, 96), bytes(range(256)) * 144).save(buffer, "PNG")
    upload = buffer.getvalue()

    response = await api.post(
        f"{B2B}/recognize",
        files={"image": ("me.png", upload, "image/png")},
        headers=bearer(created.response.session_token),
    )

    assert response.status_code == 200, response.text
    body = response.json()
    # The response itself may carry hex and bbox for the UI ...
    assert body["items"][0]["approx_bbox"] == {
        "x": 0.11,
        "y": 0.22,
        "w": 0.33,
        "h": 0.44,
    }
    token = body["recognition_token"]
    assert len(token) <= t.MAX_RECOGNITION_TOKEN_BYTES
    claims = decoded(token)
    text = json.dumps(claims, ensure_ascii=False)
    # ... the token never does.
    for item in claims["items"]:
        assert set(item) <= t.RECOGNITION_ITEM_KEYS
    for leak in (
        "#1A2B3C",
        "#D4AF37",
        "0.11",
        "0.33",
        "bbox",
        "hex",
        "data:",
        "me.png",
    ):
        assert leak not in text, leak
    assert not BASE64_RUN.search(text)
    sent_to_ai = claude.calls[0]["messages"][0]["content"]
    ai_image = next(b for b in sent_to_ai if b.get("type") == "image")
    jpeg = base64.b64decode(ai_image["source"]["data"])
    for blob in (upload, jpeg):
        for digest in (hashlib.sha256(blob).hexdigest(), hashlib.md5(blob).hexdigest()):
            assert digest not in text and digest[:16] not in text
        assert base64.b64encode(blob[:48]).decode()[:32] not in token
