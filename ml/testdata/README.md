# ml/testdata — WekalaOS Vision Test Dataset (cloth measurement)

Synthetic top-down carpet photos for testing the local vision pipeline
(`ml/wekala_vision`): ArUco corner-marker rectification → rembg segmentation →
chest-width measurement → size classification → color naming.

This folder holds the **measuring tables + generator + verifiers** (small, in
git). The **photos and GT segmentation masks** (~90 MB) ship as a GitHub
release asset:

* release `ml-test-data-v1.0` → `ml-test-data-v1.zip`
  (also regenerated locally from `generate_dataset.py`, seed `20261228`)

## Contents

| File | What it is |
|---|---|
| `ground_truth.csv` | Measuring table for the 60 clean photos (repo `ml/evaluate.py` format) |
| `edge_ground_truth.csv` | Measuring table for the overlap edge photo (expected-failure demo) |
| `manifest.json` | Per-photo ground truth: shirt index, size, chest width, length, color |
| `generate_dataset.py` | Deterministic regenerator → writes `photos/` + `alpha/` next to it |
| `verify_pipeline.py` | Fast dataset check with the repo's rectify/segment/measure/color code (no rembg) |
| `verify_e2e_rembg.py` | Full `analyze()` end-to-end check (downloads the rembg model on first run) |

The zip also contains `photos/` (63 JPGs) and `alpha/` (63 GT masks).

## Contents of the photo set

* `carpet_01..60.jpg` — 60 clean carpet photos (200 × 190 cm, 4 ArUco markers
  `DICT_4X4_50` ids 0=TL 1=TR 2=BR 3=BL), 2–4 flat t-shirts each = **169 shirts**
* `edge_missing_marker.jpg` — marker 2 taped over → expect `markers missing`
* `edge_overlap.jpg` — two overlapping shirts + two solos → expect
  `possibly_overlapping` flag on the merged blob
* `edge_empty.jpg` — no shirts → expect `no shirts`

Distribution: S 40, M 47, L 52, XL 16, XXL 14; all 20 palette colors covered;
six shirts sit inside the ±1 cm low-confidence boundary zone.

Geometry mirrors `ml/config.json` (px_per_cm 20, size ranges S 48–52 / M 52–55 /
L 55–58 / XL 58–61 / XXL 61+). Shirt chest band = rows 30–40 % of mask height
with vertical sides, so the pipeline's median-row measurement recovers the
intended width. Shirts stay ≥ 8 cm inside the carpet and rows/pairs are ≥ 8 cm
apart, so clean photos never false-trigger the overlap flag.

## Verified results

* 60/60 clean photos: all 4 markers detected by `wekala_vision.rectify`
* Repo pipeline code + GT alpha: width MAE **0.06 cm**, size **169/169**,
  color **169/169**
* `ml/evaluate.py` full run (real rembg `isnet-general-use`): width MAE
  **0.16 cm** (p90 0.15), size exact **97.6 %** (±1: 99.4 %), color **97.6 %**,
  4 `shirt_index_missing` (rembg merged two close shirts — the dataset's
  intended signal), 0 markers/overlap/no-shirt failures
* End-to-end `analyze()` on 4 sampled photos: width within 0.1 cm of GT,
  size + color exact

## How to use it

### Official eval (repo `ml/evaluate.py`)

```powershell
cd ml
py -3.11 -m venv .venv ; .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# download ml-test-data-v1.zip from the release, then:
mkdir data\photos ; # extract zip contents into data\ (photos\ + ground_truth.csv)
python evaluate.py --carpet-width-cm 200 --carpet-height-cm 190
```

(Or point `--data-dir` at the unzipped dataset folder; it must contain
`ground_truth.csv` + `photos\`.)

### Fast self-check / e2e sample

```powershell
pip install opencv-python-headless numpy scikit-learn pillow
python verify_pipeline.py    # no rembg needed
python verify_e2e_rembg.py   # runs real analyze() on 4 photos
```

### Regenerate / enlarge the set

```powershell
python generate_dataset.py   # deterministic; tune N_CLEAN / SEED at the top
```

## Notes

* Photos are flat-top synthetic renders (no camera-angle/zoom variation) to
  keep ground truth exact. For real-photo robustness, add your own shots to
  `photos\` + matching rows in `ground_truth.csv`.
* `edge_overlap.jpg` expects: merged blob flagged `possibly_overlapping`,
  rows 1–2 (green/navy) measured correctly, row 0 width/size/color wrong by
  construction.
