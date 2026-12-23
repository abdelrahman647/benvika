"""Classical Lab k-means color naming (no ML model)."""

from __future__ import annotations

import cv2
import numpy as np
from sklearn.cluster import KMeans

# 20-color named palette in sRGB (hex)
PALETTE_HEX: list[tuple[str, str]] = [
    ("black", "#171717"),
    ("charcoal", "#3f4247"),
    ("gray", "#80848a"),
    ("silver", "#bcc0c4"),
    ("white", "#f4f4f2"),
    ("cream", "#ece3cf"),
    ("beige", "#cfc0a4"),
    ("brown", "#6b472d"),
    ("tan", "#a87e51"),
    ("red", "#b8292f"),
    ("burgundy", "#6e1d2f"),
    ("pink", "#e38ea8"),
    ("orange", "#df6c24"),
    ("yellow", "#e3c53b"),
    ("olive", "#626b36"),
    ("green", "#2b7a44"),
    ("teal", "#1d7a7f"),
    ("blue", "#285ea8"),
    ("navy", "#1c2d4f"),
    ("purple", "#673b8f"),
]


def _hex_to_bgr_uint8(hex_color: str) -> np.ndarray:
    value = hex_color.lstrip("#")
    r = int(value[0:2], 16)
    g = int(value[2:4], 16)
    b = int(value[4:6], 16)
    return np.array([b, g, r], dtype=np.uint8)


def _bgr_to_cie_lab(bgr_pixels: np.ndarray) -> np.ndarray:
    """Convert an (N, 3) uint8 BGR array into float32 CIE Lab (L 0..100, a/b -128..127)."""
    lab_u8 = cv2.cvtColor(bgr_pixels.reshape(-1, 1, 3), cv2.COLOR_BGR2LAB).reshape(-1, 3)
    lab = lab_u8.astype(np.float32)
    lab[:, 0] *= 100.0 / 255.0
    lab[:, 1] -= 128.0
    lab[:, 2] -= 128.0
    return lab


PALETTE: list[tuple[str, np.ndarray]] = [
    (name, _bgr_to_cie_lab(_hex_to_bgr_uint8(hex_code))[0])
    for name, hex_code in PALETTE_HEX
]


def nearest_palette_name(lab_color: np.ndarray) -> str:
    """Return the name of the closest color in the 20-color Lab palette."""
    best_name = PALETTE[0][0]
    best_dist = float("inf")
    for name, ref_lab in PALETTE:
        dist = float(np.linalg.norm(lab_color - ref_lab))
        if dist < best_dist:
            best_dist = dist
            best_name = name
    return best_name


def _erode_mask(mask: np.ndarray, fraction: float = 0.10) -> np.ndarray:
    """Erode mask inward by ~fraction of its shorter bounding-box dimension."""
    binary = (mask > 0).astype(np.uint8) * 255
    ys, xs = np.where(binary > 0)
    if ys.size == 0:
        return binary

    h = int(ys.max() - ys.min() + 1)
    w = int(xs.max() - xs.min() + 1)
    k = max(3, int(round(min(h, w) * fraction)))
    if k % 2 == 0:
        k += 1

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    eroded = cv2.erode(binary, kernel, iterations=1)
    # Fallback if erosion removed every pixel on a very thin/small synthetic mask
    return eroded if np.any(eroded > 0) else binary


def dominant_colors(
    image_bgr: np.ndarray,
    mask: np.ndarray,
    k: int = 3,
    secondary_min_share: float = 0.20,
    max_sample_pixels: int = 12000,
) -> dict[str, str | None]:
    """Identify dominant and optional secondary color names from a masked shirt."""
    eroded = _erode_mask(mask, fraction=0.10)
    pixels = image_bgr[eroded > 0]
    if pixels.shape[0] == 0:
        return {"color": "gray", "secondary_color": None}

    if pixels.shape[0] > max_sample_pixels:
        rng = np.random.default_rng(42)
        indices = rng.choice(pixels.shape[0], size=max_sample_pixels, replace=False)
        pixels = pixels[indices]

    lab = _bgr_to_cie_lab(pixels)

    # Drop brightest 5% and darkest 5% by L channel
    if lab.shape[0] >= 20:
        lo, hi = np.percentile(lab[:, 0], [5, 95])
        keep = (lab[:, 0] >= lo) & (lab[:, 0] <= hi)
        if np.any(keep):
            lab = lab[keep]

    n_distinct = len(np.unique(np.round(lab, decimals=2), axis=0))
    n_clusters = min(k, lab.shape[0], n_distinct)
    if n_clusters <= 1:
        mean_lab = lab.mean(axis=0)
        return {"color": nearest_palette_name(mean_lab), "secondary_color": None}

    km = KMeans(n_clusters=n_clusters, n_init=5, random_state=42)
    labels = km.fit_predict(lab)
    counts = np.bincount(labels, minlength=n_clusters)
    order = np.argsort(-counts)

    total = float(counts.sum())
    primary_idx = int(order[0])
    primary_name = nearest_palette_name(km.cluster_centers_[primary_idx])

    secondary_name: str | None = None
    if len(order) > 1:
        second_idx = int(order[1])
        second_share = counts[second_idx] / total
        candidate = nearest_palette_name(km.cluster_centers_[second_idx])
        if second_share > secondary_min_share and candidate != primary_name:
            secondary_name = candidate

    return {"color": primary_name, "secondary_color": secondary_name}
