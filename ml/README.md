# WekalaOS Local Vision Baseline (`/ml`)

Local Python 3.11+ computer-vision pipeline that takes one top-down photo of a carpet with 4 ArUco corner markers and flat t-shirts, and outputs per shirt:

- `width_cm` (chest width, median over rows 30%–40% of mask height)
- `length_cm` (full mask height)
- `size` and `size_confidence` (from editable `config.json`)
- `color` and optional `secondary_color` (Lab k-means, no ML)
- 1200×1200 white-background JPEG cutout with 8% margin

Everything runs locally — no cloud APIs.

## Windows Setup

From the repo root in PowerShell:

```powershell
cd ml
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

*(If Python 3.11 is not installed, `py -3.12 -m venv .venv` also works.)*

## 1. Generate Printable ArUco Markers

```powershell
python -m wekala_vision.markers
```

This writes `ml\out\markers.png` with `DICT_4X4_50` IDs `0–3` (8 cm squares, labeled):
- `0` Top-Left
- `1` Top-Right
- `2` Bottom-Right
- `3` Bottom-Left

Print at **100% scale** (disable "Fit to page"), tape the four markers to the carpet corners, and measure the **center-to-center** width and height in cm.

## 2. Run Tests

```powershell
pytest
```

## 3. Configure Size Ranges

Edit `ml\config.json` to adjust chest-width ranges (cm), `rembg_model` (default `isnet-general-use`), `px_per_cm` (default `20`), `min_blob_area_cm2` (`400`), and `overlap_area_factor` (`1.8`).

## 4. Evaluate on Ground Truth Data

1. Copy `ml\ground_truth.template.csv` to `ml\data\ground_truth.csv`.
2. Put your carpet photos in `ml\data\photos\`.
3. Run:

```powershell
python evaluate.py --carpet-width-cm 160 --carpet-height-cm 120
```

Outputs width MAE and p90 error (cm), size exact & ±1 accuracy, color accuracy, and failure counts (`markers missing`, `overlapping`, `no shirts`).

## Data & Privacy

`/ml/data`, `/ml/.venv`, `/ml/out`, and `/ml/models` are gitignored so photos, models, and virtual environments are never committed.
