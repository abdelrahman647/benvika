"""Generate a large synthetic test dataset for the WekalaOS local vision pipeline.

Produces (in this folder):
  photos/carpet_XX.jpg   - top-down carpet photos with 4 ArUco markers + flat t-shirts
  photos/edge_XX.jpg    - 3 failure-mode photos (missing marker / overlap / empty)
  ground_truth.csv       - photo, shirt_index, tag_size, chest_width_cm, color (clean 60 photos)
  edge_ground_truth.csv  - rows for the overlap photo (expected failure demo)
  manifest.json          - per-photo ground-truth detail

Geometry (mirrors ml/config.json, px_per_cm=20):
  - carpet 200 x 190 cm  -> 4000 x 3800 px between the 4 marker centers
  - markers: DICT_4X4_50 ids 0(TL) 1(TR) 2(BR) 3(BL), 8 cm squares + quiet zone
  - shirt chest band = rows 30%-40% of mask height, sides vertical there,
    so the pipeline's median-row measurement recovers the intended width
  - sizes: S 49-51.8, M 53-54.8, L 55.2-57.5, XL 59-60.8, XXL 62-68 cm
    (a few widths sit within 1 cm of a boundary -> low-confidence zone test)
"""
from __future__ import annotations

import csv
import json
import random
import sys
from collections import Counter
from pathlib import Path

import cv2
import numpy as np

try:  # use the repo's marker generator when running from inside a cloned ml/
    from wekala_vision import markers as _mv
except Exception:
    _mv = None

HERE = Path(__file__).resolve().parent
PHOTOS = HERE / "photos"
ALPHA = HERE / "alpha"
PHOTOS.mkdir(parents=True, exist_ok=True)
ALPHA.mkdir(parents=True, exist_ok=True)

# ------------------------------------------------- constants
PX_PER_CM = 20.0
CARPET_W_CM, CARPET_H_CM = 200.0, 190.0
CARPET_W = int(round(CARPET_W_CM * PX_PER_CM))   # 4000
CARPET_H = int(round(CARPET_H_CM * PX_PER_CM))   # 3800
MARKER_PX = int(round(8 * PX_PER_CM))            # 160
QZ = 12                                          # quiet-zone border px
MARGIN = MARKER_PX // 2 + QZ + 30                # canvas margin beyond carpet (122)
CANVAS_W = CARPET_W + 2 * MARGIN
CANVAS_H = CARPET_H + 2 * MARGIN
CX0, CY0 = MARGIN, MARGIN                        # carpet top-left in canvas coords

SIZE_RANGES = {"S": (48.0, 52.0), "M": (52.0, 55.0), "L": (55.0, 58.0),
               "XL": (58.0, 61.0), "XXL": (61.0, 68.0)}
SIZE_WIDTHS = {"S": (49.0, 51.5), "M": (53.0, 54.5), "L": (55.5, 57.5),
               "XL": (59.0, 60.5), "XXL": (62.0, 68.0)}
SIZE_LENGTHS = {"S": (62, 66), "M": (64, 68), "L": (68, 72),
                "XL": (72, 76), "XXL": (76, 80)}
LOW_CONF_WIDTHS = [51.8, 54.8, 55.2, 58.2, 60.8, 61.2]

PALETTE = {
    "black": (23, 23, 23), "charcoal": (63, 66, 71), "gray": (128, 132, 138),
    "silver": (188, 192, 196), "white": (244, 244, 242), "cream": (236, 227, 207),
    "beige": (207, 192, 164), "brown": (107, 71, 45), "tan": (168, 126, 81),
    "red": (184, 41, 47), "burgundy": (110, 29, 47), "pink": (227, 142, 168),
    "orange": (223, 108, 36), "yellow": (227, 197, 59), "olive": (98, 107, 54),
    "green": (43, 122, 68), "teal": (29, 122, 127), "blue": (40, 94, 168),
    "navy": (28, 45, 79), "purple": (103, 59, 143),
}
SHADE = {n: tuple(int(max(0, c * 0.68)) for c in rgb) for n, rgb in PALETTE.items()}

N_CLEAN = 60
SEED = 20261228
PAD = 48


def make_marker(marker_id: int, side: int) -> np.ndarray:
    if _mv is not None:
        try:
            return _mv.generate_marker_image(marker_id, side)
        except Exception:
            pass
    dictionary = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_4X4_50)
    if hasattr(cv2.aruco, "generateImageMarker"):
        return cv2.aruco.generateImageMarker(dictionary, marker_id, side)
    return cv2.aruco.drawMarker(dictionary, marker_id, side)


def make_carpet() -> np.ndarray:
    """Warm light-gray woven carpet with a mild photo vignette."""
    rng = np.random.default_rng(4242)
    carpet = np.full((CANVAS_H, CANVAS_W, 3), (213, 211, 206), np.float32)
    y, x = np.mgrid[0:CANVAS_H, 0:CANVAS_W]
    carpet += (np.sin((x + y) * (np.pi / 14.0)) * 3.0)[..., None]
    carpet += (np.sin(x * (np.pi / 47.0)) * 1.5)[..., None]
    carpet += rng.normal(0, 1.4, carpet.shape)
    cx, cy = CANVAS_W / 2.0, CANVAS_H / 2.0
    dmax = np.sqrt(cx * cx + cy * cy)
    d = np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
    carpet *= (1.0 - 0.08 * (d / dmax) ** 2)[..., None]
    return np.clip(carpet, 0, 255).astype(np.uint8)


def shirt_masks(w_cm: float, l_cm: float, rng: random.Random):
    """(fg, sleeves) binary masks; rows 30-40% of height are exactly w_cm wide
    with vertical sides, so the pipeline's chest-band measurement recovers w_cm."""
    Wpx = int(round(w_cm * PX_PER_CM))
    H = int(round(l_cm * PX_PER_CM))
    sh = int(Wpx * 0.88)
    sl_w = int(Wpx * 0.24)
    sl_end = int(H * 0.26)          # sleeves end ABOVE the 30% chest band
    M_w = int(Wpx * 1.36) + 2 * PAD
    img = np.zeros((H + 2 * PAD, M_w), np.uint8)
    cx, cy = M_w // 2, H // 2 + PAD
    ys0, ysl, yhem = cy - H // 2, cy - H // 2 + sl_end, cy + H // 2

    torso = np.array([
        [cx - sh // 2, ys0], [cx + sh // 2, ys0],
        [cx + Wpx // 2, ysl], [cx + Wpx // 2, yhem],
        [cx - Wpx // 2, yhem], [cx - Wpx // 2, ysl],
    ])
    sleeve_l = np.array([
        [cx - sh // 2, ys0 + 2],
        [cx - sh // 2 - int(sl_w * 0.85), ys0 + int(sl_end * 0.4)],
        [cx - sh // 2 - sl_w, ys0 + sl_end],
        [cx - sh // 2 - int(sl_w * 0.2), ys0 + sl_end + 6],
        [cx - sh // 2, ys0 + int(sl_end * 0.7)],
    ])
    sleeve_r = sleeve_l.copy()
    sleeve_r[:, 0] = 2 * cx - sleeve_l[:, 0]
    collar = np.array([
        [cx - int(Wpx * 0.13), ys0 - 2], [cx + int(Wpx * 0.13), ys0 - 2],
        [cx + int(Wpx * 0.08), ys0 + int(H * 0.045)], [cx - int(Wpx * 0.08), ys0 + int(H * 0.045)],
    ])

    mask = np.zeros_like(img)
    cv2.fillPoly(mask, [torso, sleeve_l, sleeve_r], 255)
    cv2.fillPoly(mask, [collar], 0)
    sl = np.zeros_like(img)
    cv2.fillPoly(sl, [sleeve_l, sleeve_r], 255)
    sl = cv2.bitwise_and(sl, mask)

    angle = rng.uniform(-2, 2)
    if angle:
        mrot = cv2.getRotationMatrix2D((cx, cy), angle, 1.0)
        mask = cv2.warpAffine(mask, mrot, (mask.shape[1], mask.shape[0]),
                               flags=cv2.INTER_NEAREST, borderValue=0)
        sl = cv2.warpAffine(sl, mrot, (sl.shape[1], sl.shape[0]),
                            flags=cv2.INTER_NEAREST, borderValue=0)
        sl = cv2.bitwise_and(sl, mask)
    return mask, sl


def paint(canvas, alpha, x0, y0, fg, sl, color_name, np_rng):
    fh, fw = fg.shape
    sx0, sy0 = max(0, x0), max(0, y0)
    x1, y1 = min(CANVAS_W, x0 + fw), min(CANVAS_H, y0 + fh)
    if x1 <= sx0 or y1 <= sy0:
        return
    sub = fg[sy0 - y0:y1 - y0, sx0 - x0:x1 - x0].astype(bool)
    sls = sl[sy0 - y0:y1 - y0, sx0 - x0:x1 - x0].astype(bool)
    main = np.array(PALETTE[color_name])[::-1].astype(np.float32)   # sRGB -> BGR
    shade = np.array(SHADE[color_name])[::-1].astype(np.float32)
    patch = main + np_rng.normal(0, 2.0, (y1 - sy0, x1 - sx0, 3))
    patch[sls] = shade + np_rng.normal(0, 1.6, (y1 - sy0, x1 - sx0, 3))[sls]
    region = canvas[sy0:y1, sx0:x1]
    region[sub] = patch[sub]
    if alpha is not None:
        alpha[sy0:y1, sx0:x1][sub] = 255


def add_markers(canvas):
    positions = {0: (CX0, CY0), 1: (CX0 + CARPET_W, CY0),
                 2: (CX0 + CARPET_W, CY0 + CARPET_H), 3: (CX0, CY0 + CARPET_H)}
    for mid, (mx, my) in positions.items():
        mk = cv2.cvtColor(make_marker(mid, MARKER_PX), cv2.COLOR_GRAY2BGR)
        cv2.rectangle(canvas, (mx - MARKER_PX // 2 - QZ, my - MARKER_PX // 2 - QZ),
                      (mx + MARKER_PX // 2 + QZ, my + MARKER_PX // 2 + QZ), (250, 250, 250), -1)
        canvas[my - MARKER_PX // 2:my + MARKER_PX // 2,
               mx - MARKER_PX // 2:mx + MARKER_PX // 2] = mk


def build_photo(carpet, rng, np_rng, layout, cover_marker=None):
    """layout: list of (size, w_cm, l_cm, color, row) with row in {0,1}."""
    canvas = carpet.copy()
    add_markers(canvas)
    alpha = np.zeros((CANVAS_H, CANVAS_W), np.uint8)
    top_h = max([int(l * PX_PER_CM) for s, w, l, c, r in layout if r == 0], default=0)
    row0_y = CY0 + int(8 * PX_PER_CM)
    row1_y = row0_y + top_h + int(8 * PX_PER_CM)

    placed = []  # (x0, y0, size, w_cm, l_cm, color)
    for row in (0, 1):
        shirts = [it for it in layout if it[4] == row]
        if not shirts:
            continue
        y = row0_y if row == 0 else row1_y
        y0 = y + 30
        if len(shirts) == 1:
            size, w, l, color, _ = shirts[0]
            fg, sl = shirt_masks(w, l, rng)
            ext = int(w * PX_PER_CM * 1.36)
            cx_target = CX0 + CARPET_W // 2 + rng.randint(-40, 40)
            x0 = cx_target - fg.shape[1] // 2
            x0 = max(CX0 + 40, min(x0, CX0 + CARPET_W - 40 - fg.shape[1]))
            paint(canvas, alpha, x0, y0, fg, sl, color, np_rng)
            placed.append((x0, y0, size, w, l, color))
        else:
            exts = [int(w * PX_PER_CM * 1.36) for _, w, _, _, _ in shirts]
            gap = int(8 * PX_PER_CM)
            total = sum(exts) + gap * (len(shirts) - 1)
            start = CX0 + max(60, (CARPET_W - total) // 2)
            for k, it in enumerate(shirts):
                size, w, l, color, _ = it
                fg, sl = shirt_masks(w, l, rng)
                cx = start + exts[k] // 2
                x0 = cx - fg.shape[1] // 2
                paint(canvas, alpha, x0, y0, fg, sl, color, np_rng)
                placed.append((x0, y0, size, w, l, color))
                start += exts[k] + gap

    if cover_marker is not None:
        positions = {0: (CX0, CY0), 1: (CX0 + CARPET_W, CY0),
                     2: (CX0 + CARPET_W, CY0 + CARPET_H), 3: (CX0, CY0 + CARPET_H)}
        mx, my = positions[cover_marker]
        cv2.rectangle(canvas, (mx - MARKER_PX // 2 - QZ - 6, my - MARKER_PX // 2 - QZ - 6),
                      (mx + MARKER_PX // 2 + QZ + 6, my + MARKER_PX // 2 + QZ + 6),
                      (252, 252, 250), -1)

    # same deterministic indexing rule as segment.py: (10cm top bin, x)
    placed.sort(key=lambda p: (p[1] // 200, p[0]))

    # guard: every shirt must be its own connected component (no merges)
    ncc = cv2.connectedComponents((alpha > 0).astype(np.uint8), 8)[0] - 1
    if ncc != len(placed):
        raise LayoutCollision(ncc, len(placed))
    return canvas, placed, alpha


class LayoutCollision(RuntimeError):
    def __init__(self, found, expected):
        super().__init__(f"shirt blobs merged: found {found}, expected {expected}")
        self.found, self.expected = found, expected


def pick_layout(rng: random.Random, low_conf_pool: list) -> list:
    kind = rng.choices([2, 3, 4], weights=[40, 35, 25])[0]
    pairs = {(2,): [(0, 1), (1, 1)], (3,): [(0, 2), (1, 1)], (4,): [(0, 2), (1, 2)]}
    layout = []
    for row, n in pairs[(kind,)]:
        side = n > 1
        for _ in range(n):
            if low_conf_pool and not side:
                w = low_conf_pool.pop()
                size = next(s for s, (a, b) in SIZE_RANGES.items() if a <= w < b)
            else:
                size = rng.choice(["S", "M", "L"] if side else list(SIZE_RANGES))
                a, b = SIZE_WIDTHS[size]
                if side and size == "L":
                    b = min(b, 56.0)
                w = round(rng.uniform(a, b), 1)
            l0, l1 = SIZE_LENGTHS[size]
            layout.append((size, w, round(rng.uniform(l0, l1), 1),
                           rng.choice(list(PALETTE)), row))
    return layout


def make_edge_photos(carpet):
    """Return (files, edge_rows)."""
    files, edge_rows = [], []

    # 1) marker 2 covered with tape -> expected: "markers missing"
    rng = random.Random(1111)
    np_rng = np.random.default_rng(7)
    canvas, _, alpha_mm = build_photo(carpet, rng, np_rng, pick_layout(rng, []), cover_marker=2)
    files.append("edge_missing_marker.jpg")
    cv2.imwrite(str(PHOTOS / files[0]), canvas, [cv2.IMWRITE_JPEG_QUALITY, 92])

    # 2) two L-shirts overlapping + one solo below -> merged blob is >1.8x median
    #    area, expected: "possibly_overlapping" flag + merged width/size/color
    rng = random.Random(2222)
    np_rng = np.random.default_rng(8)
    canvas = carpet.copy()
    add_markers(canvas)
    alpha = np.zeros((CANVAS_H, CANVAS_W), np.uint8)
    y_top = CY0 + int(8 * PX_PER_CM) + 30
    red_fg, red_sl = shirt_masks(56.5, 71.0, rng)
    blue_fg, blue_sl = shirt_masks(56.0, 70.0, rng)
    x_red = CX0 + int(45 * PX_PER_CM)
    x_blue = x_red + int(30 * PX_PER_CM)   # heavy overlap (~38 cm wide shirt, 30 cm offset)
    paint(canvas, alpha, x_red, y_top, red_fg, red_sl, "red", np_rng)
    paint(canvas, alpha, x_blue, y_top, blue_fg, blue_sl, "blue", np_rng)
    green_fg, green_sl = shirt_masks(50.0, 64.0, rng)
    y_bot = CY0 + int(84 * PX_PER_CM) + 30
    x_green = CX0 + int(27 * PX_PER_CM)
    paint(canvas, alpha, x_green, y_bot, green_fg, green_sl, "green", np_rng)
    navy_fg, navy_sl = shirt_masks(50.5, 64.5, rng)
    x_navy = x_green + green_fg.shape[1] + int(8 * PX_PER_CM)
    paint(canvas, alpha, x_navy, y_bot, navy_fg, navy_sl, "navy", np_rng)
    files.append("edge_overlap.jpg")
    cv2.imwrite(str(PHOTOS / files[1]), canvas, [cv2.IMWRITE_JPEG_QUALITY, 92])
    edge_rows.append({"photo": "edge_overlap.jpg", "shirt_index": 0, "tag_size": "L",
                      "chest_width_cm": 56.5, "color": "red"})
    edge_rows.append({"photo": "edge_overlap.jpg", "shirt_index": 1, "tag_size": "S",
                      "chest_width_cm": 50.0, "color": "green"})
    edge_rows.append({"photo": "edge_overlap.jpg", "shirt_index": 2, "tag_size": "S",
                      "chest_width_cm": 50.5, "color": "navy"})

    # 3) empty carpet -> expected: "no shirts"
    canvas = carpet.copy()
    add_markers(canvas)
    files.append("edge_empty.jpg")
    cv2.imwrite(str(PHOTOS / files[2]), canvas, [cv2.IMWRITE_JPEG_QUALITY, 92])
    return files, edge_rows, {"edge_overlap.jpg": alpha,
                               "edge_missing_marker.jpg": alpha_mm,
                               "edge_empty.jpg": np.zeros((CANVAS_H, CANVAS_W), np.uint8)}


def main() -> int:
    rng_master = random.Random(SEED)
    low_conf = list(LOW_CONF_WIDTHS)
    rng_master.shuffle(low_conf)

    carpet = make_carpet()
    manifest, clean_rows = [], []

    for i in range(1, N_CLEAN + 1):
        base_seed = rng_master.randrange(2**31)
        photo = f"carpet_{i:02d}.jpg"
        for attempt in range(32):
            rng = random.Random(base_seed + 7919 * attempt)
            np_rng = np.random.default_rng(hash(rng.random()) & 0xFFFFFFFF)
            layout = pick_layout(rng, low_conf)
            try:
                canvas, placed, alpha = build_photo(carpet, rng, np_rng, layout)
                break
            except LayoutCollision as e:
                if attempt == 31:
                    raise RuntimeError(f"photo {i}: {e} after 32 attempts")
        cv2.imwrite(str(PHOTOS / photo), canvas, [cv2.IMWRITE_JPEG_QUALITY, 92])
        stem = Path(photo).stem
        cv2.imwrite(str(ALPHA / f"{stem}.png"), alpha)
        manifest.append({"photo": photo, "carpet_cm": [CARPET_W_CM, CARPET_H_CM],
                         "seed": SEED,
                         "shirts": [{"index": k, "size": p[2], "width_cm": p[3],
                                     "length_cm": p[4], "color": p[5]}
                                    for k, p in enumerate(placed)]})
        for k, p in enumerate(placed):
            clean_rows.append({"photo": photo, "shirt_index": k, "tag_size": p[2],
                               "chest_width_cm": p[3], "color": p[5]})

    _, edge_rows, edge_alphas = make_edge_photos(carpet)
    for name, alpha in edge_alphas.items():
        if alpha is not None:
            cv2.imwrite(str(ALPHA / f"{Path(name).stem}.png"), alpha)

    clean_rows.sort(key=lambda r: (r["photo"], r["shirt_index"]))
    fields = ["photo", "shirt_index", "tag_size", "chest_width_cm", "color"]
    with (HERE / "ground_truth.csv").open("w", newline="", encoding="utf-8-sig") as f:
        wcsv = csv.DictWriter(f, fieldnames=fields)
        wcsv.writeheader()
        wcsv.writerows(clean_rows)
    with (HERE / "edge_ground_truth.csv").open("w", newline="", encoding="utf-8-sig") as f:
        wcsv = csv.DictWriter(f, fieldnames=fields)
        wcsv.writeheader()
        wcsv.writerows(edge_rows)
    (HERE / "manifest.json").write_text(json.dumps(manifest, indent=2))

    print(f"clean photos: {N_CLEAN}  clean rows: {len(clean_rows)}")
    print("sizes:", dict(Counter(r["tag_size"] for r in clean_rows)))
    print("colors:", dict(Counter(r["color"] for r in clean_rows)))
    print("edge photos: edge_missing_marker / edge_overlap / edge_empty")
    return 0


if __name__ == "__main__":
    sys.exit(main())
