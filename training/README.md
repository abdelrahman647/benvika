# Local garment calibration

Run `python training/train.py` from the repository root with Python 3, NumPy and curl.
This downloads the pinned CC0 [xkcd survey](https://xkcd.com/color/rgb.txt).
Only the RGB values and broad labels are used. Internet access is needed for
training, never for color inference. The deterministic split is by RGB hash.
The initial 418 training swatches and 111 evaluation swatches test broad
English color labels. They do not measure accuracy on clothing photographs.
The algorithm fits extra weighted RGB cluster centers for common classes,
preserving hand-tuned anchor colors. Review results before replacing
`lib/colorCalibration.json` with `build/vision-candidate.json`.

For future batches add reviewed fabric samples to `build/reviewed-colors.csv`
with columns `rgb,label,license,source`. Use hex RGB, an existing palette label,
CC0 or owned, and a public URL or internal reference ID. No private details.
Use central fabric pixels under different lighting. Keep independent test
garments separate. Re-run when new examples arrive. No unattended production
updates. Run npm test and the production build before testing on phones.

## Next garment dataset

Collect original photos of laid-flat tops with visible straight tape and
separated sleeves, ideally different phones, backgrounds and light. Record
two tape positions and readings, flat chest width and shoulder-to-hem length
in cm for each piece, plus a reviewed foreground mask excluding hands, hangers
and tape. Include failures and multi-piece scenes. Split by garment, never by
crop. Keep permission records. Compare mask IoU, missed or merged items,
absolute errors in cm, color accuracy and incorrect confident size selections.
Web product shots without scale cannot supply centimeter targets. Keep the
current U2NetP model until a candidate beats it on unseen annotated garments.
