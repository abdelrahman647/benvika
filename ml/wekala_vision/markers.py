"""Generate printable ArUco corner markers for carpet rectification."""

from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ARUCO_DICT_NAME = "DICT_4X4_50"
MARKER_IDS = (0, 1, 2, 3)
MARKER_LABELS = {
    0: "ID 0 — Top-Left",
    1: "ID 1 — Top-Right",
    2: "ID 2 — Bottom-Right",
    3: "ID 3 — Bottom-Left",
}
DEFAULT_DPI = 300
DEFAULT_SIZE_CM = 8.0


def get_aruco_dictionary() -> cv2.aruco.Dictionary:
    return cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50)


def generate_marker_image(marker_id: int, side_px: int) -> np.ndarray:
    """Return a single-channel uint8 ArUco marker image of size side_px x side_px."""
    dictionary = get_aruco_dictionary()
    if hasattr(cv2.aruco, "generateImageMarker"):
        return cv2.aruco.generateImageMarker(dictionary, marker_id, side_px)
    return cv2.aruco.drawMarker(dictionary, marker_id, side_px)


def _cm_to_px(cm: float, dpi: int) -> int:
    return int(round(cm / 2.54 * dpi))


def _load_font(size_px: int) -> ImageFont.ImageFont:
    for name in ("arial.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size_px)
        except OSError:
            continue
    return ImageFont.load_default()


def make_markers(
    output_path: str | Path | None = None,
    size_cm: float = DEFAULT_SIZE_CM,
    dpi: int = DEFAULT_DPI,
) -> Path:
    """Write a printable sheet with ArUco markers 0-3 (8 cm squares) to /ml/out/markers.png."""
    if output_path is None:
        output_path = Path(__file__).resolve().parent.parent / "out" / "markers.png"
    else:
        output_path = Path(output_path)

    output_path.parent.mkdir(parents=True, exist_ok=True)

    marker_px = _cm_to_px(size_cm, dpi)
    margin_px = _cm_to_px(1.5, dpi)
    gap_x_px = _cm_to_px(2.0, dpi)
    gap_y_px = _cm_to_px(2.2, dpi)
    label_h_px = _cm_to_px(1.0, dpi)
    header_h_px = _cm_to_px(1.8, dpi)
    border_px = _cm_to_px(0.3, dpi)

    # 2x2 layout arranged as printed: 0 TL, 1 TR, 3 BL, 2 BR
    grid = ((0, 1), (3, 2))
    cell_w = marker_px + 2 * border_px
    cell_h = marker_px + 2 * border_px + label_h_px

    sheet_w = 2 * margin_px + 2 * cell_w + gap_x_px
    sheet_h = 2 * margin_px + header_h_px + 2 * cell_h + gap_y_px

    sheet = Image.new("RGB", (sheet_w, sheet_h), "white")
    draw = ImageDraw.Draw(sheet)

    title_font = _load_font(max(18, int(dpi * 0.16)))
    subtitle_font = _load_font(max(14, int(dpi * 0.10)))
    label_font = _load_font(max(14, int(dpi * 0.12)))

    draw.text(
        (margin_px, margin_px),
        f"WekalaOS Carpet Markers ({ARUCO_DICT_NAME}, {size_cm:g} cm x {size_cm:g} cm)",
        fill="black",
        font=title_font,
    )
    draw.text(
        (margin_px, margin_px + int(header_h_px * 0.45)),
        f"Print at 100% scale (no fit-to-page) at {dpi} DPI. Tape center-to-center and measure carpet width & height.",
        fill="#444444",
        font=subtitle_font,
    )

    for row_idx, row_ids in enumerate(grid):
        for col_idx, marker_id in enumerate(row_ids):
            x0 = margin_px + col_idx * (cell_w + gap_x_px)
            y0 = margin_px + header_h_px + row_idx * (cell_h + gap_y_px)

            # Thin guide box around the marker quiet zone
            draw.rectangle(
                [x0, y0, x0 + cell_w, y0 + marker_px + 2 * border_px],
                outline="#bbbbbb",
                width=2,
            )

            marker_arr = generate_marker_image(marker_id, marker_px)
            marker_img = Image.fromarray(marker_arr).convert("RGB")
            sheet.paste(marker_img, (x0 + border_px, y0 + border_px))

            # Center crosshair ticks on the outer quiet-zone border
            cx = x0 + cell_w // 2
            cy = y0 + border_px + marker_px // 2
            tick = max(8, border_px // 2)
            draw.line([(cx, y0 - tick), (cx, y0 + tick)], fill="#888888", width=2)
            draw.line(
                [(cx, y0 + marker_px + 2 * border_px - tick), (cx, y0 + marker_px + 2 * border_px + tick)],
                fill="#888888",
                width=2,
            )
            draw.line([(x0 - tick, cy), (x0 + tick, cy)], fill="#888888", width=2)
            draw.line(
                [(x0 + cell_w - tick, cy), (x0 + cell_w + tick, cy)],
                fill="#888888",
                width=2,
            )

            draw.text(
                (x0, y0 + marker_px + 2 * border_px + int(label_h_px * 0.2)),
                MARKER_LABELS[marker_id],
                fill="black",
                font=label_font,
            )

    sheet.save(output_path, format="PNG", dpi=(dpi, dpi))
    return output_path


if __name__ == "__main__":
    out = make_markers()
    print(f"Wrote printable markers to {out}")
