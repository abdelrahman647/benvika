"""Pytest suite for synthetic geometry, measurement, color naming, and rectification."""

from __future__ import annotations

import base64
import io

import cv2
import numpy as np
import pytest
from PIL import Image

from wekala_vision.color import dominant_colors
from wekala_vision.markers import generate_marker_image
from wekala_vision.measure import classify_size
from wekala_vision.pipeline import analyze_rectified
from wekala_vision.rectify import MarkersNotFoundError, rectify_image
from wekala_vision.whitebg import make_white_bg_jpeg


def _hex_to_bgr(hex_color: str) -> tuple[int, int, int]:
    value = hex_color.lstrip("#")
    return (int(value[4:6], 16), int(value[2:4], 16), int(value[0:2], 16))


def test_synthetic_rectified_rectangles_measure_within_0_2_cm():
    px_per_cm = 20
    canvas_w_cm, canvas_h_cm = 160, 100
    canvas_w_px = canvas_w_cm * px_per_cm
    canvas_h_px = canvas_h_cm * px_per_cm

    image = np.full((canvas_h_px, canvas_w_px, 3), 230, dtype=np.uint8)
    mask = np.zeros((canvas_h_px, canvas_w_px), dtype=np.uint8)

    # Two shirts with known dimensions: (x_cm, y_cm, w_cm, h_cm, color_hex)
    specs = [
        (10, 12, 50.0, 70.0, "#171717"),  # black, S (48-52)
        (80, 12, 56.5, 74.0, "#285ea8"),  # blue, L (55-58)
    ]
    for x_cm, y_cm, w_cm, h_cm, color_hex in specs:
        x0 = int(round(x_cm * px_per_cm))
        y0 = int(round(y_cm * px_per_cm))
        x1 = int(round((x_cm + w_cm) * px_per_cm))
        y1 = int(round((y_cm + h_cm) * px_per_cm))
        cv2.rectangle(image, (x0, y0), (x1 - 1, y1 - 1), _hex_to_bgr(color_hex), thickness=-1)
        cv2.rectangle(mask, (x0, y0), (x1 - 1, y1 - 1), 255, thickness=-1)

    result = analyze_rectified(image, mask, px_per_cm=px_per_cm)
    assert result["version"] == "1.0"
    assert result["px_per_cm"] == px_per_cm
    assert result["warnings"] == []
    assert len(result["shirts"]) == 2

    first, second = result["shirts"]
    assert abs(first["width_cm"] - 50.0) <= 0.2
    assert abs(first["length_cm"] - 70.0) <= 0.2
    assert first["size"] == "S"
    assert first["color"] == "black"
    assert first["flags"] == []

    assert abs(second["width_cm"] - 56.5) <= 0.2
    assert abs(second["length_cm"] - 74.0) <= 0.2
    assert second["size"] == "L"
    assert second["color"] == "blue"
    assert second["flags"] == []

    cutout_bytes = base64.b64decode(first["cutout_jpeg_base64"])
    cutout_img = Image.open(io.BytesIO(cutout_bytes))
    assert cutout_img.size == (1200, 1200)
    assert cutout_img.format == "JPEG"


def test_size_confidence_low_near_boundary():
    size, conf = classify_size(52.3)
    assert size == "M"
    assert conf == "low"

    size, conf = classify_size(53.5)
    assert size == "M"
    assert conf == "high"

    size, conf = classify_size(63.0)
    assert size == "XXL"
    assert conf == "high"


@pytest.mark.parametrize(
    "hex_color,expected_name",
    [
        ("#181818", "black"),
        ("#f3f3f0", "white"),
        ("#b8292f", "red"),
        ("#285ea8", "blue"),
        ("#2b7a44", "green"),
        ("#e3c53b", "yellow"),
    ],
)
def test_color_namer_solid_colors(hex_color: str, expected_name: str):
    image = np.full((300, 300, 3), _hex_to_bgr(hex_color), dtype=np.uint8)
    mask = np.zeros((300, 300), dtype=np.uint8)
    cv2.rectangle(mask, (40, 40), (260, 260), 255, thickness=-1)

    colors = dominant_colors(image, mask)
    assert colors["color"] == expected_name
    assert colors["secondary_color"] is None


def test_color_namer_secondary_color_over_20_percent():
    image = np.full((300, 300, 3), _hex_to_bgr("#171717"), dtype=np.uint8)
    # Bottom ~35% of mask painted bright red
    cv2.rectangle(image, (0, 180), (299, 299), _hex_to_bgr("#b8292f"), thickness=-1)
    mask = np.zeros((300, 300), dtype=np.uint8)
    cv2.rectangle(mask, (40, 40), (260, 260), 255, thickness=-1)

    colors = dominant_colors(image, mask)
    assert colors["color"] == "black"
    assert colors["secondary_color"] == "red"


def test_rectify_raises_when_markers_missing():
    blank = np.full((600, 800, 3), 240, dtype=np.uint8)
    with pytest.raises(MarkersNotFoundError, match="found 0"):
        rectify_image(blank, carpet_width_cm=100, carpet_height_cm=80)


def test_rectify_synthetic_markers_round_trip():
    canvas = np.full((1200, 1600, 3), 245, dtype=np.uint8)
    marker_px = 140
    half = marker_px // 2
    centers = {
        0: (180, 180),
        1: (1420, 180),
        2: (1420, 1020),
        3: (180, 1020),
    }
    for marker_id, (cx, cy) in centers.items():
        marker = generate_marker_image(marker_id, marker_px)
        marker_bgr = cv2.cvtColor(marker, cv2.COLOR_GRAY2BGR)
        canvas[cy - half : cy + half, cx - half : cx + half] = marker_bgr

    rectified, _ = rectify_image(canvas, carpet_width_cm=124, carpet_height_cm=84, px_per_cm=10)
    assert rectified.shape == (840, 1240, 3)


def test_whitebg_jpeg_output_dimensions_and_margin():
    image = np.full((400, 200, 3), _hex_to_bgr("#285ea8"), dtype=np.uint8)
    mask = np.full((400, 200), 255, dtype=np.uint8)
    jpg = make_white_bg_jpeg(image, mask)
    img = Image.open(io.BytesIO(jpg))
    assert img.size == (1200, 1200)
    # Corner pixel inside the 8% white margin must be pure/near white
    corner = img.getpixel((10, 10))
    assert all(ch >= 250 for ch in corner)
