"""End-to-end check: run the repo's full analyze() (markers + rembg + segment +
measure + color) on a few dataset photos and compare with ground truth."""
from __future__ import annotations

import csv
import sys
from pathlib import Path

import cv2

HERE = Path(__file__).resolve().parent
for cand in (HERE.parent, HERE.parent.parent / "repo" / "ml", HERE / ".." / "repo" / "ml"):
    if (cand / "wekala_vision").is_dir():
        sys.path.insert(0, str(cand))
        break

from wekala_vision.pipeline import PipelineError, analyze  # noqa: E402

SAMPLES = ["carpet_01.jpg", "carpet_14.jpg", "carpet_33.jpg", "carpet_45.jpg"]


def main() -> int:
    gt: dict[str, list[dict]] = {}
    with (HERE / "ground_truth.csv").open(encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            gt.setdefault(row["photo"], []).append(row)

    for photo in SAMPLES:
        print(f"--- {photo} (downloading/rembg model on first use) ---", flush=True)
        try:
            res = analyze((HERE / "photos" / photo).read_bytes(),
                          carpet_width_cm=200, carpet_height_cm=190)
        except PipelineError as e:
            print("PipelineError:", e)
            continue
        blobs = {s["shirt_index"]: s for s in res["shirts"]}
        for row in gt[photo]:
            idx = int(row["shirt_index"])
            s = blobs.get(idx)
            if s is None:
                print(f"  idx{idx}: NO BLOB (got {sorted(blobs)})")
                continue
            ok_w = abs(s["width_cm"] - float(row["chest_width_cm"])) < 1.5
            ok_s = s["size"] == row["tag_size"].upper()
            ok_c = s["color"] == row["color"].lower() or (
                s.get("secondary_color") or "") == row["color"].lower()
            print(f"  idx{idx}: width {s['width_cm']}cm (GT {row['chest_width_cm']}, ok={ok_w})"
                  f"  size {s['size']}/{row['tag_size']}{'(conf ' + s['size_confidence'] + ')' if ok_s else ''}"
                  f"  color {s['color']}/{row['color']} ok={ok_c}")
        print("  warnings:", res.get("warnings"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
