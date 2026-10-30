"""Tests for app.prompts.b2b.common (B2B Implementation Plan, sections 5.1 and 5.6)."""

import re
import subprocess
import sys
from pathlib import Path

import pytest

from app.b2b import vocabulary as v
from app.prompts.b2b import common
from app.prompts.b2b.common import (
    B2B_LANGUAGE_LINES,
    language_line,
    vocabulary_reference,
)

BACKEND_ROOT = Path(__file__).resolve().parents[2]


# --- Language lines -------------------------------------------------------------


def test_every_vocabulary_language_has_a_line():
    assert set(B2B_LANGUAGE_LINES) == set(v.LANGUAGES)
    assert len(B2B_LANGUAGE_LINES) == 8
    for lang in v.LANGUAGES:
        assert B2B_LANGUAGE_LINES[lang].strip()


@pytest.mark.parametrize("lang", v.LANGUAGES)
def test_language_line_returns_own_line(lang):
    assert language_line(lang) == B2B_LANGUAGE_LINES[lang]


@pytest.mark.parametrize(
    "lang,needle",
    [
        ("ja", "Japanese"),
        ("ko", "Korean"),
        ("zh", "Simplified Chinese"),
        ("si", "Sinhala"),
    ],
)
def test_language_lines_name_the_language(lang, needle):
    assert needle in language_line(lang)


def test_sinhala_keeps_english_fashion_terms_style():
    line = language_line("si")
    assert "everyday conversation" in line
    assert "'outfit'" in line


@pytest.mark.parametrize("lang", ["de", "xx", "", None, 42, "english"])
def test_unknown_language_falls_back_to_english(lang):
    assert language_line(lang) == B2B_LANGUAGE_LINES["en"]


@pytest.mark.parametrize(
    "tag,lang", [("fi-FI", "fi"), ("ZH_Hans", "zh"), ("ja-JP", "ja")]
)
def test_region_tags_resolve_to_language(tag, lang):
    assert language_line(tag) == B2B_LANGUAGE_LINES[lang]


# --- Vocabulary reference ---------------------------------------------------------


def test_vocabulary_reference_is_identical_across_calls():
    first = vocabulary_reference()
    common.vocabulary_reference.cache_clear()
    second = vocabulary_reference()
    assert first == second
    assert first.encode("utf-8") == second.encode("utf-8")


def test_vocabulary_reference_is_identical_across_processes():
    code = (
        "import sys; from app.prompts.b2b.common import vocabulary_reference;"
        " sys.stdout.buffer.write(vocabulary_reference().encode('utf-8'))"
    )
    outputs = set()
    for seed in ("0", "1", "12345"):
        result = subprocess.run(
            [sys.executable, "-c", code],
            cwd=BACKEND_ROOT,
            env={"PYTHONHASHSEED": seed, "PATH": ""},
            capture_output=True,
            check=True,
        )
        outputs.add(result.stdout)
    assert len(outputs) == 1
    assert outputs.pop().decode("utf-8") == vocabulary_reference()


def test_vocabulary_reference_has_no_volatile_content():
    text = vocabulary_reference()
    assert not re.search(r"\d{4}-\d{2}-\d{2}", text)
    assert text.endswith("\n")
    assert all(ch.isprintable() for ch in text.replace("\n", ""))


def _words(text: str) -> set:
    return set(re.findall(r"[A-Za-z_]+", text))


@pytest.mark.parametrize(
    "name,values",
    [
        ("categories", v.CATEGORIES),
        ("sub_types", tuple(s for subs in v.SUB_TYPES.values() for s in subs)),
        ("colours", v.COLOUR_FAMILIES),
        ("patterns", v.PATTERNS),
        ("pattern_scales", v.PATTERN_SCALES),
        ("materials", v.MATERIALS),
        ("fits", v.FITS),
        ("audiences", v.AUDIENCES),
        ("occasions", v.OCCASIONS),
        ("seasons", v.SEASONS),
        ("collection_codes", v.COLLECTION_CODES + (v.COLLECTION_CORE,)),
    ],
)
def test_every_vocabulary_value_appears(name, values):
    words = _words(vocabulary_reference())
    missing = [value for value in values if value not in words]
    assert not missing, f"{name} missing from vocabulary_reference: {missing}"


def test_sub_types_listed_on_their_category_line():
    lines = vocabulary_reference().splitlines()
    for category in v.CATEGORIES:
        line = next(ln for ln in lines if ln.startswith(f"- {category}: "))
        listed = line.split(": ", 1)[1].split(", ")
        assert listed == list(v.SUB_TYPES[category])


def test_colour_groups_are_listed_separately():
    text = vocabulary_reference()
    assert f"- neutral: {', '.join(v.NEUTRALS)}\n" in text
    assert f"- chromatic: {', '.join(v.CHROMATIC)}\n" in text
    assert f"- metallic: {', '.join(v.METALLICS)}\n" in text
    assert f"- multi: {v.MULTI}" in text


def test_formality_meanings_appear_in_order():
    text = vocabulary_reference()
    positions = [
        text.index(f"- {level}: {v.FORMALITY[level]}\n")
        for level in range(v.FORMALITY_MIN, v.FORMALITY_MAX + 1)
    ]
    assert positions == sorted(positions)
