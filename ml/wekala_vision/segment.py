"""Foreground segmentation via local rembg and connected-component extraction."""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

import cv2
import numpy as np
from PIL import Image

DEFAULT_REMBG_MODEL = "isnet-general-use"
DEFAULT_MIN_AREA_CM2 = 400.0
DEFAULT_OVERLAP_FACTOR = 1.8


@dataclass
class ShirtBlob:
    """Single connected foreground component representing a shirt (or overlapping group)."""

    index: int
    mask: np.ndarray  # Full-image uint8 binary mask (0 or 255)
    bbox: tuple[int, int, int, int]  # (x, y, w, h)
    area_px: int
    area_cm2: float
    touches_border: bool
    flags: list[str] = field(default_factory=list)


@lru_cache(maxsize=4)
def _get_rembg_session(model_name: str) -> Any:
    from rembg import new_session

    return new_session(model_name)


def remove_background_mask(
    image_bgr: np.ndarray,
    model_name: str = DEFAULT_REMBG_MODEL,
    alpha_threshold: int = 128,
) -> np.ndarray:
    """Run local rembg on a BGR image and return a uint8 binary mask (0/255)."""
    from rembg import remove

    image_rgb = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB)
    pil_in = Image.fromarray(image_rgb)
    session = _get_rembg_session(model_name)
    pil_out = remove(pil_in, session=session, only_mask=True)
    mask_arr = np.asarray(pil_out)
    if mask_arr.ndim == 3:
        mask_arr = mask_arr[:, :, -1]
    return np.where(mask_arr >= alpha_threshold, 255, 0).astype(np.uint8)


def extract_shirts(
    fg_mask: np.ndarray,
    px_per_cm: float,
    min_area_cm2: float = DEFAULT_MIN_AREA_CM2,
    overlap_area_factor: float = DEFAULT_OVERLAP_FACTOR,
) -> list[ShirtBlob]:
    """Split a binary foreground mask into shirt blobs and flag potential overlaps."""
    if fg_mask.ndim != 2:
        raise ValueError("fg_mask must be a 2D array.")

    binary = (fg_mask > 0).astype(np.uint8)
    img_h, img_w = binary.shape
    px_per_cm2 = px_per_cm * px_per_cm
    min_area_px = min_area_cm2 * px_per_cm2

    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)

    candidates: list[ShirtBlob] = []
    for label_id in range(1, num_labels):
        area_px = int(stats[label_id, cv2.CC_STAT_AREA])
        if area_px < min_area_px:
            continue

        x = int(stats[label_id, cv2.CC_STAT_LEFT])
        y = int(stats[label_id, cv2.CC_STAT_TOP])
        w = int(stats[label_id, cv2.CC_STAT_WIDTH])
        h = int(stats[label_id, cv2.CC_STAT_HEIGHT])

        touches_border = x <= 0 or y <= 0 or (x + w) >= img_w or (y + h) >= img_h
        component_mask = np.where(labels == label_id, 255, 0).astype(np.uint8)
        candidates.append(
            ShirtBlob(
                index=0,
                mask=component_mask,
                bbox=(x, y, w, h),
                area_px=area_px,
                area_cm2=round(area_px / px_per_cm2, 2),
                touches_border=touches_border,
                flags=[],
            )
        )

    if not candidates:
        return []

    # Sort top-to-bottom, left-to-right for deterministic shirt indexing
    candidates.sort(key=lambda b: (b.bbox[1] // max(1, int(px_per_cm * 10)), b.bbox[0]))

    median_area = float(np.median([b.area_px for b in candidates]))
    for idx, blob in enumerate(candidates):
        blob.index = idx
        if blob.touches_border or (median_area > 0 and blob.area_px > overlap_area_factor * median_area):
            blob.flags.append("possibly_overlapping")

    return candidates
