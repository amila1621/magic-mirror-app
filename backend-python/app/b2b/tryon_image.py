"""
Pick the try-on image from a product's gallery (B2B Implementation Plan,
catalog image selection).

A shop product page usually has several photos: a front packshot or on-model
shot, then back views, fabric close-ups, flat-lays and lifestyle crops. FASHN
try-on wants one clean, front-facing image of the whole garment. This chooses
it from the gallery with no network and no model: the brand's feed order is a
strong prior (shops lead with the hero image), nudged by cues in the image URL.

``select_tryon_image`` is pure and deterministic, so it runs inline during
catalog import and is covered by unit tests. When it is not confident (two
look-alike candidates) it returns a low score; a later pass may escalate those
to a vision model, but import always has a reasonable pick immediately.
"""

import re
from typing import List, Tuple

# URL / filename cues, matched as whole tokens between path separators so
# "front" is not found inside an unrelated word. Front-ish words lift a
# candidate; back / detail / packaging words sink it.
_FRONT_HINTS = re.compile(
    r"(?:^|[/_.\-])(front|packshot|hero|still|main|model|look)(?:[/_.\-]|$)", re.I
)
_BACK_HINTS = re.compile(
    r"(?:^|[/_.\-])(back|rear|side|detail|zoom|close|closeup|fabric|flat|flatlay"
    r"|lay|alt|lifestyle|scale|swatch|crop)(?:[/_.\-]|$)",
    re.I,
)

POSITION_WEIGHT = 1.0  # the hero-image prior: image[0] starts highest
FRONT_BONUS = 2.0
BACK_PENALTY = 2.0
# The widest plausible gap between two candidates, used to normalise confidence.
_MAX_SPREAD = POSITION_WEIGHT + FRONT_BONUS + BACK_PENALTY


def _url_score(url: str) -> float:
    """Front cues lift, back / detail cues sink; 0 when the URL says nothing."""
    score = 0.0
    if _FRONT_HINTS.search(url):
        score += FRONT_BONUS
    if _BACK_HINTS.search(url):
        score -= BACK_PENALTY
    return score


def _candidate_score(url: str, position: int) -> float:
    """A gallery entry's score: the feed-order prior (position 0 highest, each
    later image a little lower) plus the cues in its URL."""
    return POSITION_WEIGHT / (position + 1) + _url_score(url)


def select_tryon_image(image_urls: List[str]) -> Tuple[str, float]:
    """Choose the best front/packshot image for try-on from an ordered gallery.

    Returns ``(chosen_url, confidence)`` where confidence in 0..1 is the
    normalised margin between the best and second-best candidate: ~1 for a
    clear winner, near 0 when the top two look equally good (a signal to
    escalate to a vision model later). A one-image gallery is returned as-is
    with full confidence. Raises ``ValueError`` on an empty gallery.
    """
    if not image_urls:
        raise ValueError("image_urls is empty")
    if len(image_urls) == 1:
        return image_urls[0], 1.0
    # Sort by score descending; ties keep feed order so the result is stable.
    ranked = sorted(
        ((_candidate_score(url, i), i, url) for i, url in enumerate(image_urls)),
        key=lambda entry: (-entry[0], entry[1]),
    )
    best, runner_up = ranked[0], ranked[1]
    confidence = min(1.0, (best[0] - runner_up[0]) / _MAX_SPREAD)
    return best[2], confidence
