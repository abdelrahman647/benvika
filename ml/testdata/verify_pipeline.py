"""Verify ml-test-data against the repo's own pipeline code (repo/ml).

For every clean photo:
  detect markers (wekala_vision.rectify) -> rectify photo + GT alpha mask
  -> segment (wekala_vision.segment.extract_shirts)
  -> measure (wekala_vision.measure) + color (wekala_vision.color.dominant_colors)
  -> compare width / size / color with ground_truth.csv.

Uses the saved alpha masks as the foreground so no rembg download is needed.
Run:  python verify_pipeline.py   (from this folder; expects ../repo/ml)
"""
from __future__ import annotations

import csv
import sys
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
# wekala_vision lives one level up (repo/ml) when run from the repo;
# when run from a standalone data dir, fall back to a sibling repo/ml.
for cand in (HERE.parent, HERE.parent.parent / "repo" / "ml", HERE / ".." / "repo" / "ml"):
    if (cand / "wekala_vision").is_dir():
        sys.path.insert(0, str(cand))
        break

from wekala_vision.color import dominant_colors          # noqa: E402
from wekala_vision.measure import load_config, measure_shirt  # noqa: E402
from wekala_vision.rectify import detect_markers         # noqa: E402
from wekala_vision.segment import extract_shirts         # noqa: E402

PX_PER_CM = 20.0
CARPET_W, CARPET_H = 4000, 3800  # 200 x 190 cm @ 20 px/cm
CFG = load_config()


def rectified_pair(photo_name: str):
    photo = cv2.imread(str(HERE / "photos" / photo_name))
    alpha = cv2.imread(str(HERE / "alpha" / Path(photo_name).with_suffix(".png").name), 0)
    assert photo is not None and alpha is not None, f"missing files for {photo_name}"
    centers = detect_markers(photo)
    if not all(i in centers for i in range(4)):
        return None, None, sorted(centers)
    src = np.array([centers[0], centers[1], centers[2], centers[3]], np.float32)
    dst = np.array([[0, 0], [CARPET_W - 1, 0], [CARPET_W - 1, CARPET_H - 1], [0, CARPET_H - 1]], np.float32)
    H = cv2.getPerspectiveTransform(src, dst)
    warped = cv2.warpPerspective(photo, H, (CARPET_W, CARPET_H))
    wmask = cv2.warpPerspective(alpha, H, (CARPET_W, CARPET_H), flags=cv2.INTER_NEAREST)
    return warped, (np.where(wmask >= 128, 255, 0).astype(np.uint8)), None


def main() -> int:
    gt: dict[str, list[dict]] = {}
    with (HERE / "ground_truth.csv").open(encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            gt.setdefault(row["photo"], []).append(row)

    width_errs, size_exact, size_ok1, color_ok, total, no_shirt_photos = [], 0, 0, 0, 0, 0
    size_by: dict[str, list[bool]] = {}
    for photo, rows in sorted(gt.items()):
        warped, mask, found = rectified_pair(photo)
        if mask is None:
            print(f"{photo}: MARKERS NOT FOUND {found}")
            continue
        blobs = extract_shirts(mask, px_per_cm=PX_PER_CM,
                               min_area_cm2=float(CFG["min_blob_area_cm2"]),
                               overlap_area_factor=float(CFG["overlap_area_factor"]))
        if not blobs:
            no_shirt_photos += 1
            print(f"{photo}: pipeline found NO shirts (unexpected)")
            continue
        by_idx = {b.index: b for b in blobs}
        for row in rows:
            idx = int(row["shirt_index"])
            blob = by_idx.get(idx)
            if blob is None:
                print(f"{photo} idx{idx}: no blob (got {sorted(by_idx)})")
                continue
            m = measure_shirt(blob.mask, px_per_cm=PX_PER_CM, config=CFG)
            c = dominant_colors(warped, blob.mask)
            gt_w = float(row["chest_width_cm"])
            width_errs.append(abs(m["width_cm"] - gt_w))
            total += 1
            ok_s = m["size"] == row["tag_size"].upper()
            if ok_s:
                size_exact += 1
            size_by.setdefault(row["tag_size"], []).append(ok_s)
            if c["color"] == row["color"].lower() or (c.get("secondary_color") or "") == row["color"].lower():
                color_ok += 1
            else:
                print(f"{photo} idx{idx}: color GT {row['color']} -> {c}")

    import statistics
    print("\n===== dataset verification (repo pipeline code, GT alpha as fg) =====")
    print(f"photos checked: {len(gt)}  no-shirts: {no_shirt_photos}")
    print(f"width  MAE: {statistics.mean(width_errs):.2f} cm   p90: {np.percentile(width_errs, 90):.2f} cm   max: {max(width_errs):.2f} cm")
    print(f"size   exact: {size_exact}/{total}   by-size: " +
          "  ".join(f"{s}:{sum(v)}/{len(v)}" for s, v in sorted(size_by.items())))
    print(f"color  correct: {color_ok}/{total}")

    # edge photos
    print("\n===== edge cases =====")
    for name, expect in [("edge_missing_marker", "markers missing"),
                         ("edge_empty", "no shirts"),
                         ("edge_overlap", "possibly_overlapping")]:
        warped, mask, found = rectified_pair(f"{name}.jpg")
        if mask is None:
            print(f"{name}: found markers {found} -> expected '{expect}'"
                  + ("" if found == [0, 1, 3] else "  !! UNEXPECTED DETECTION"))
            continue
        blobs = extract_shirts(mask, px_per_cm=PX_PER_CM,
                               min_area_cm2=float(CFG["min_blob_area_cm2"]),
                               overlap_area_factor=float(CFG["overlap_area_factor"]))
        flags = [f for b in blobs for f in b.flags]
        print(f"{name}: blobs={len(blobs)} flags={flags} (expected: {expect})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
