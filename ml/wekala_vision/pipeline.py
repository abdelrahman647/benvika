"""End-to-end local vision analysis pipeline."""

from __future__ import annotations

import base64
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from .color import dominant_colors
from .measure import load_config, measure_shirt
from .rectify import MarkersNotFoundError, rectify_image
from .segment import extract_shirts, remove_background_mask
from .whitebg import make_white_bg_jpeg

CONTRACT_VERSION = "1.0"


class PipelineError(RuntimeError):
    """Structured pipeline failure with a machine-readable reason."""

    def __init__(self, reason: str, message: str):
        self.reason = reason
        super().__init__(message)


def _decode_image(image_bytes: bytes) -> np.ndarray:
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    image_bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if image_bgr is None:
        raise PipelineError("invalid_image", "Could not decode input image bytes.")
    return image_bgr


def analyze_rectified(
    rectified_bgr: np.ndarray,
    fg_mask: np.ndarray,
    px_per_cm: float,
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Run segmentation, measurement, color naming, and cutout generation on a rectified image."""
    cfg = config if config is not None else load_config()
    blobs = extract_shirts(
        fg_mask,
        px_per_cm=px_per_cm,
        min_area_cm2=float(cfg.get("min_blob_area_cm2", 400.0)),
        overlap_area_factor=float(cfg.get("overlap_area_factor", 1.8)),
    )

    warnings: list[str] = []
    if not blobs:
        warnings.append("no_shirts")

    shirts: list[dict[str, Any]] = []
    for blob in blobs:
        measurements = measure_shirt(blob.mask, px_per_cm=px_per_cm, config=cfg)
        colors = dominant_colors(rectified_bgr, blob.mask)
        cutout_bytes = make_white_bg_jpeg(rectified_bgr, blob.mask)

        x, y, w, h = blob.bbox
        if "possibly_overlapping" in blob.flags and "possibly_overlapping" not in warnings:
            warnings.append("possibly_overlapping")

        shirts.append(
            {
                "shirt_index": blob.index,
                "bbox_px": {"x": x, "y": y, "w": w, "h": h},
                "area_cm2": blob.area_cm2,
                "width_cm": measurements["width_cm"],
                "length_cm": measurements["length_cm"],
                "size": measurements["size"],
                "size_confidence": measurements["size_confidence"],
                "color": colors["color"],
                "secondary_color": colors["secondary_color"],
                "flags": list(blob.flags),
                "cutout_jpeg_base64": base64.b64encode(cutout_bytes).decode("ascii"),
            }
        )

    return {
        "version": CONTRACT_VERSION,
        "px_per_cm": px_per_cm,
        "shirts": shirts,
        "warnings": warnings,
    }


def analyze(
    image_bytes: bytes,
    carpet_width_cm: float,
    carpet_height_cm: float,
    config_path: str | Path | None = None,
    rembg_model: str | None = None,
) -> dict[str, Any]:
    """Analyze a single top-down carpet photo with 4 ArUco markers and flat shirts.

    Returns:
        {
            "version": "1.0",
            "px_per_cm": 20,
            "shirts": [...],
            "warnings": [...]
        }
    """
    cfg = load_config(config_path)
    px_per_cm = float(cfg.get("px_per_cm", 20))
    model_name = rembg_model or str(cfg.get("rembg_model", "isnet-general-use"))

    image_bgr = _decode_image(image_bytes)

    try:
        rectified_bgr, _ = rectify_image(
            image_bgr,
            carpet_width_cm=carpet_width_cm,
            carpet_height_cm=carpet_height_cm,
            px_per_cm=px_per_cm,
        )
    except MarkersNotFoundError as exc:
        raise PipelineError("markers_missing", str(exc)) from exc

    fg_mask = remove_background_mask(rectified_bgr, model_name=model_name)
    return analyze_rectified(rectified_bgr, fg_mask, px_per_cm=px_per_cm, config=cfg)
