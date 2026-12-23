"""Evaluate the local vision pipeline against /ml/data/ground_truth.csv."""

from __future__ import annotations

import argparse
import csv
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import numpy as np

from wekala_vision.pipeline import PipelineError, analyze

SIZE_ORDER = ["S", "M", "L", "XL", "XXL"]
SIZE_INDEX = {size: idx for idx, size in enumerate(SIZE_ORDER)}

DEFAULT_DATA_DIR = Path(__file__).resolve().parent / "data"


def _normalize_size(value: str) -> str:
    return value.strip().upper()


def _normalize_color(value: str) -> str:
    return value.strip().lower()


def evaluate(
    data_dir: Path,
    carpet_width_cm: float,
    carpet_height_cm: float,
    rembg_model: str | None = None,
) -> dict[str, Any]:
    csv_path = data_dir / "ground_truth.csv"
    photos_dir = data_dir / "photos"

    if not csv_path.exists():
        raise FileNotFoundError(
            f"Ground truth CSV not found at {csv_path}. "
            "Copy ground_truth.template.csv to data/ground_truth.csv and fill it in."
        )

    rows_by_photo: dict[str, list[dict[str, str]]] = defaultdict(list)
    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        required = {"photo", "shirt_index", "tag_size", "chest_width_cm", "color"}
        if not reader.fieldnames or not required.issubset({f.strip() for f in reader.fieldnames}):
            raise ValueError(f"ground_truth.csv must contain columns: {sorted(required)}")
        for row in reader:
            photo_name = row["photo"].strip()
            if not photo_name:
                continue
            rows_by_photo[photo_name].append(row)

    width_errors: list[float] = []
    size_exact = 0
    size_within_one = 0
    size_total = 0
    color_exact = 0
    color_total = 0
    failures: Counter[str] = Counter()

    for photo_name, rows in sorted(rows_by_photo.items()):
        photo_path = photos_dir / photo_name
        if not photo_path.exists():
            failures["photo_missing"] += 1
            continue

        image_bytes = photo_path.read_bytes()
        try:
            result = analyze(
                image_bytes,
                carpet_width_cm=carpet_width_cm,
                carpet_height_cm=carpet_height_cm,
                rembg_model=rembg_model,
            )
        except PipelineError as exc:
            if exc.reason == "markers_missing":
                failures["markers missing"] += 1
            else:
                failures[exc.reason] += 1
            continue

        warnings = set(result.get("warnings", []))
        shirts = result.get("shirts", [])
        if not shirts or "no_shirts" in warnings:
            failures["no shirts"] += 1
            continue

        if "possibly_overlapping" in warnings:
            failures["overlapping"] += 1

        by_index = {int(s["shirt_index"]): s for s in shirts}
        for row in rows:
            idx = int(row["shirt_index"])
            pred = by_index.get(idx)
            if pred is None:
                failures["shirt_index_missing"] += 1
                continue

            gt_width = float(row["chest_width_cm"])
            width_errors.append(abs(float(pred["width_cm"]) - gt_width))

            gt_size = _normalize_size(row["tag_size"])
            pred_size = _normalize_size(pred["size"])
            size_total += 1
            if pred_size == gt_size:
                size_exact += 1
                size_within_one += 1
            elif gt_size in SIZE_INDEX and pred_size in SIZE_INDEX:
                if abs(SIZE_INDEX[pred_size] - SIZE_INDEX[gt_size]) <= 1:
                    size_within_one += 1

            gt_color = _normalize_color(row["color"])
            pred_color = _normalize_color(pred["color"])
            pred_secondary = _normalize_color(pred.get("secondary_color") or "")
            color_total += 1
            if gt_color == pred_color or (pred_secondary and gt_color == pred_secondary):
                color_exact += 1

    width_mae = float(np.mean(width_errors)) if width_errors else None
    width_p90 = float(np.percentile(width_errors, 90)) if width_errors else None

    return {
        "photos": len(rows_by_photo),
        "shirts_evaluated": len(width_errors),
        "width_mae_cm": width_mae,
        "width_p90_cm": width_p90,
        "size_exact_acc": (size_exact / size_total) if size_total else None,
        "size_within_one_acc": (size_within_one / size_total) if size_total else None,
        "color_acc": (color_exact / color_total) if color_total else None,
        "failures": dict(failures),
    }


def _fmt_pct(value: float | None) -> str:
    return "n/a" if value is None else f"{value * 100:.1f}%"


def _fmt_cm(value: float | None) -> str:
    return "n/a" if value is None else f"{value:.2f} cm"


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate WekalaOS local vision pipeline.")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--carpet-width-cm", type=float, required=True)
    parser.add_argument("--carpet-height-cm", type=float, required=True)
    parser.add_argument("--rembg-model", type=str, default=None)
    args = parser.parse_args()

    summary = evaluate(
        data_dir=args.data_dir,
        carpet_width_cm=args.carpet_width_cm,
        carpet_height_cm=args.carpet_height_cm,
        rembg_model=args.rembg_model,
    )

    print("=== WekalaOS Vision Evaluation ===")
    print(f"Photos:              {summary['photos']}")
    print(f"Shirts evaluated:    {summary['shirts_evaluated']}")
    print(f"Width MAE:           {_fmt_cm(summary['width_mae_cm'])}")
    print(f"Width p90 error:     {_fmt_cm(summary['width_p90_cm'])}")
    print(f"Size exact accuracy: {_fmt_pct(summary['size_exact_acc'])}")
    print(f"Size ±1 accuracy:    {_fmt_pct(summary['size_within_one_acc'])}")
    print(f"Color accuracy:      {_fmt_pct(summary['color_acc'])}")
    print("Failures by reason:")
    if summary["failures"]:
        for reason in ("markers missing", "overlapping", "no shirts"):
            print(f"  - {reason}: {summary['failures'].get(reason, 0)}")
        for reason, count in summary["failures"].items():
            if reason not in ("markers missing", "overlapping", "no shirts"):
                print(f"  - {reason}: {count}")
    else:
        print("  - markers missing: 0")
        print("  - overlapping: 0")
        print("  - no shirts: 0")


if __name__ == "__main__":
    main()
