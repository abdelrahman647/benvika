"""Render a shirt cutout onto a 1200x1200 white square JPEG with 8% margin."""

from __future__ import annotations

import io

import cv2
import numpy as np
from PIL import Image

CANVAS_SIZE = 1200
MARGIN_FRACTION = 0.08


def make_white_bg_jpeg(
    image_bgr: np.ndarray,
    mask: np.ndarray,
    canvas_size: int = CANVAS_SIZE,
    margin_fraction: float = MARGIN_FRACTION,
    quality: int = 92,
) -> bytes:
    """Return JPEG bytes of the masked object centered on a white square canvas."""
    ys, xs = np.where(mask > 0)
    if ys.size == 0:
        canvas = Image.new("RGB", (canvas_size, canvas_size), "white")
        buf = io.BytesIO()
        canvas.save(buf, format="JPEG", quality=quality)
        return buf.getvalue()

    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1

    crop_rgb = cv2.cvtColor(image_bgr[y0:y1, x0:x1], cv2.COLOR_BGR2RGB)
    crop_mask = (mask[y0:y1, x0:x1] > 0).astype(np.uint8) * 255

    # Composite cleanly onto pure white
    alpha = (crop_mask[:, :, None].astype(np.float32)) / 255.0
    white = np.full_like(crop_rgb, 255, dtype=np.uint8)
    comp = (crop_rgb.astype(np.float32) * alpha + white.astype(np.float32) * (1.0 - alpha)).astype(np.uint8)

    obj = Image.fromarray(comp, mode="RGB")
    obj_w, obj_h = obj.size
    max_side = int(round(canvas_size * (1.0 - 2.0 * margin_fraction)))
    scale = min(max_side / obj_w, max_side / obj_h)
    new_w = max(1, int(round(obj_w * scale)))
    new_h = max(1, int(round(obj_h * scale)))

    resized = obj.resize((new_w, new_h), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (canvas_size, canvas_size), "white")
    offset_x = (canvas_size - new_w) // 2
    offset_y = (canvas_size - new_h) // 2
    canvas.paste(resized, (offset_x, offset_y))

    buf = io.BytesIO()
    canvas.save(buf, format="JPEG", quality=quality, optimize=True)
    return buf.getvalue()
