"""Measure shirt length/width in cm and map chest width to a garment size."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np

DEFAULT_CONFIG_PATH = Path(__file__).resolve().parent.parent / "config.json"


def load_config(config_path: str | Path | None = None) -> dict[str, Any]:
    path = Path(config_path) if config_path else DEFAULT_CONFIG_PATH
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def classify_size(
    width_cm: float,
    config: dict[str, Any] | None = None,
) -> tuple[str, str]:
    """Return (size_label, size_confidence) from chest width ranges in config.json.

    size_confidence is "low" when width_cm is within boundary_margin_cm (default 1.0 cm)
    of any size boundary.
    """
    cfg = config if config is not None else load_config()
    ranges: list[dict[str, Any]] = cfg["size_ranges_cm"]
    margin = float(cfg.get("size_boundary_margin_cm", 1.0))

    if not ranges:
        raise ValueError("config.size_ranges_cm must not be empty.")

    chosen = ranges[-1]["size"]
    for entry in ranges:
        max_cm = entry.get("max_cm")
        if max_cm is None or width_cm < float(max_cm):
            chosen = entry["size"]
            break

    boundaries: set[float] = set()
    for entry in ranges:
        if entry.get("min_cm") is not None:
            boundaries.add(float(entry["min_cm"]))
        if entry.get("max_cm") is not None:
            boundaries.add(float(entry["max_cm"]))

    near_boundary = any(abs(width_cm - b) <= margin for b in boundaries)
    confidence = "low" if near_boundary else "high"
    return chosen, confidence


def measure_shirt(
    mask: np.ndarray,
    px_per_cm: float,
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Measure a single shirt binary mask.

    - length_cm: full mask height in cm
    - width_cm: median row width over rows 30%-40% of the height (chest at ~35%)
    """
    if mask.ndim != 2:
        raise ValueError("mask must be a 2D array.")
    if px_per_cm <= 0:
        raise ValueError("px_per_cm must be positive.")

    ys, xs = np.where(mask > 0)
    if ys.size == 0:
        raise ValueError("Cannot measure an empty mask.")

    y_min = int(ys.min())
    y_max = int(ys.max())
    height_px = y_max - y_min + 1
    length_cm = height_px / px_per_cm

    row_start = y_min + int(np.floor(height_px * 0.30))
    row_end = y_min + int(np.ceil(height_px * 0.40))
    row_start = max(y_min, min(row_start, y_max))
    row_end = max(row_start + 1, min(row_end, y_max + 1))

    row_widths: list[int] = []
    for y in range(row_start, row_end):
        row_xs = np.where(mask[y] > 0)[0]
        if row_xs.size > 0:
            row_widths.append(int(row_xs.max() - row_xs.min() + 1))

    if not row_widths:
        raise ValueError("No foreground pixels found in the 30%-40% chest band.")

    width_px = float(np.median(row_widths))
    width_cm = width_px / px_per_cm
    size, size_confidence = classify_size(width_cm, config=config)

    return {
        "width_cm": round(width_cm, 2),
        "length_cm": round(length_cm, 2),
        "size": size,
        "size_confidence": size_confidence,
    }
