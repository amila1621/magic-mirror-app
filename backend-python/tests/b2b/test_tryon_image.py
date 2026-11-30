"""
Front-image selection for try-on (app.b2b.tryon_image.select_tryon_image).

Pure function: no DB, no network. Covers the feed-order prior, the URL cues
that override it, the confidence margin and the edge cases.
"""

import pytest

from app.b2b.tryon_image import select_tryon_image

H = "https://cdn.shop.example"


def test_empty_gallery_raises():
    with pytest.raises(ValueError):
        select_tryon_image([])


def test_single_image_is_returned_with_full_confidence():
    url = f"{H}/dress.jpg"
    assert select_tryon_image([url]) == (url, 1.0)


def test_feed_order_is_the_default_when_no_url_cues():
    gallery = [f"{H}/a.jpg", f"{H}/b.jpg", f"{H}/c.jpg"]
    chosen, confidence = select_tryon_image(gallery)
    assert chosen == gallery[0]  # the hero image
    assert confidence < 0.3  # look-alikes: low confidence, nothing to go on


def test_a_front_cue_overrides_a_back_lead_image():
    # The feed led with the back shot; the front shot is second.
    gallery = [f"{H}/dress_back.jpg", f"{H}/dress_front.jpg"]
    chosen, confidence = select_tryon_image(gallery)
    assert chosen == f"{H}/dress_front.jpg"
    assert confidence > 0.5


def test_front_lead_image_is_a_confident_winner():
    gallery = [f"{H}/p_front.jpg", f"{H}/p_back.jpg", f"{H}/p_detail.jpg"]
    chosen, confidence = select_tryon_image(gallery)
    assert chosen == f"{H}/p_front.jpg"
    assert confidence > 0.7


def test_detail_and_flatlay_images_lose_to_an_on_model_shot():
    gallery = [f"{H}/p_flat.jpg", f"{H}/p_model.jpg", f"{H}/p_fabric_detail.jpg"]
    assert select_tryon_image(gallery)[0] == f"{H}/p_model.jpg"


@pytest.mark.parametrize("cue", ["back", "rear", "side", "zoom", "swatch", "lifestyle"])
def test_known_back_or_detail_cues_sink_a_candidate(cue):
    gallery = [f"{H}/p_{cue}.jpg", f"{H}/p_front.jpg"]
    assert select_tryon_image(gallery)[0] == f"{H}/p_front.jpg"


def test_equal_cues_keep_feed_order():
    # Both front; the earlier one wins, so the result is stable.
    gallery = [f"{H}/a_front.jpg", f"{H}/b_front.jpg"]
    assert select_tryon_image(gallery)[0] == f"{H}/a_front.jpg"


def test_a_cue_inside_an_unrelated_word_is_not_matched():
    # "comeback" / "backend" must not count as a back-view cue.
    gallery = [f"{H}/comeback-collection.jpg", f"{H}/second.jpg"]
    assert select_tryon_image(gallery)[0] == f"{H}/comeback-collection.jpg"
