// Automatic garment-size detection from the product photo in intake.
// The pure filtering/decision helpers are separated from the browser OCR
// runner so they can be unit tested without DOM or Tesseract.

import {
  detectSize,
  type DetectOptions,
  type DetectionStatus,
  type SizeDetection,
} from "../size-scanner/sizeUtils";
import { normalizeTag, sizes } from "../../lib/sizeChart";

type TesseractModule = typeof import("tesseract.js");
type OcrWorker = Awaited<ReturnType<TesseractModule["createWorker"]>>;

interface OcrWord {
  text: string;
  confidence: number;
}
interface OcrLine {
  words?: OcrWord[];
}
interface OcrParagraph {
  lines?: OcrLine[];
}
interface OcrBlock {
  paragraphs?: OcrParagraph[];
}

export interface IntakeSizeCandidate {
  /** Canonical size from the shared XXS–XXL chart. */
  size: string;
  /** OCR confidence, 0–100. */
  confidence: number;
}

export interface IntakeSizeResult {
  /** Size that is safe to auto-fill; null unless a confident chart size was read. */
  size: string | null;
  status: DetectionStatus;
  /** Chart-valid sizes OCR saw, strongest first (for non-destructive suggestions). */
  candidates: IntakeSizeCandidate[];
  /** True when the strongest read is outside the shared chart (e.g. 42 or XXXL). */
  outOfChart: boolean;
}

/**
 * Convert raw OCR size detection into an intake suggestion restricted to the
 * shared chart sizes. Numeric, waist/length and XXXL reads are never applied
 * or suggested as buttons.
 */
export function intakeSizeFromDetection(
  detection: SizeDetection,
  allowedSizes: readonly string[] = sizes,
): IntakeSizeResult {
  const allowed = new Set(allowedSizes.map(normalizeTag).filter(Boolean));
  const seen = new Set<string>();
  const candidates: IntakeSizeCandidate[] = [];
  for (const candidate of detection.candidates) {
    const canonical = normalizeTag(candidate.size);
    if (!canonical || !allowed.has(canonical) || seen.has(canonical)) continue;
    seen.add(canonical);
    candidates.push({ size: canonical, confidence: candidate.confidence });
  }

  const bestCanonical = detection.best ? normalizeTag(detection.best.size) : "";
  const bestAllowed =
    bestCanonical && allowed.has(bestCanonical) ? bestCanonical : null;
  const outOfChart = detection.best !== null && bestAllowed === null;

  if (detection.status === "confident" && bestAllowed) {
    return { size: bestAllowed, status: "confident", candidates, outOfChart };
  }

  const status: DetectionStatus =
    candidates.length === 0
      ? "none"
      : detection.status === "ambiguous"
        ? "ambiguous"
        : "uncertain";
  return { size: null, status, candidates, outOfChart };
}

/** Detect a chart size from already-extracted OCR text and confidences. */
export function intakeSizeFromText(
  text: string,
  options: DetectOptions = {},
  allowedSizes: readonly string[] = sizes,
): IntakeSizeResult {
  return intakeSizeFromDetection(detectSize(text, options), allowedSizes);
}

export interface AutoSizeToken {
  file: File;
  request: number;
}

export interface AutoSizeChoiceState {
  /** Current size value for the piece. */
  size: string;
  /** True when the seller chose/typed the size, so OCR must not overwrite it. */
  manual: boolean;
}

export type AutoSizeDecision =
  | { commit: false; reason: "stale" }
  | { commit: true; apply: false; reason: "manual" | "filled" | "uncertain" }
  | { commit: true; apply: true; size: string };

/**
 * Decide whether a finished OCR read may be stored for the active piece and
 * whether it may fill the size field. Stale reads are discarded; confident
 * reads never overwrite a seller's manual or already-filled size.
 */
export function decideAutoSize(
  token: AutoSizeToken,
  active: AutoSizeToken | null,
  result: IntakeSizeResult,
  state: AutoSizeChoiceState,
): AutoSizeDecision {
  if (!active || active.request !== token.request || active.file !== token.file) {
    return { commit: false, reason: "stale" };
  }
  if (result.status !== "confident" || !result.size) {
    return { commit: true, apply: false, reason: "uncertain" };
  }
  if (state.manual) {
    return { commit: true, apply: false, reason: "manual" };
  }
  if (state.size.trim() !== "") {
    return { commit: true, apply: false, reason: "filled" };
  }
  return { commit: true, apply: true, size: result.size };
}

const MAX_OCR_SIDE = 1600;

function abortError() {
  const error = new Error("Size scan cancelled.");
  error.name = "AbortError";
  return error;
}

/** Resize and contrast-stretch the product photo to grayscale for OCR. */
async function prepareProductImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    image.src = url;
    await image.decode();
    const sourceWidth = image.naturalWidth;
    const sourceHeight = image.naturalHeight;
    if (!sourceWidth || !sourceHeight) throw new Error("Could not open that photo.");

    const scale = Math.min(1, MAX_OCR_SIDE / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("This device cannot prepare the photo.");

    // White base so transparent PNGs do not turn black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    const pixels = context.getImageData(0, 0, width, height);
    normalizeForOcr(pixels.data);
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function normalizeForOcr(data: Uint8ClampedArray) {
  const count = Math.floor(data.length / 4);
  if (!count) return;
  const histogram = new Uint32Array(256);
  let total = 0;

  for (let i = 0; i < data.length; i += 4) {
    const luma = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    data[i] = luma;
    data[i + 1] = luma;
    data[i + 2] = luma;
    histogram[luma] += 1;
    total += luma;
  }

  const mean = total / count;
  let accumulated = 0;
  let low = 0;
  for (let value = 0; value < 256; value += 1) {
    accumulated += histogram[value];
    if (accumulated >= count * 0.02) {
      low = value;
      break;
    }
  }
  accumulated = 0;
  let high = 255;
  for (let value = 0; value < 256; value += 1) {
    accumulated += histogram[value];
    if (accumulated >= count * 0.98) {
      high = value;
      break;
    }
  }
  // Flat/blank photos have no useful contrast to stretch.
  if (high - low < 24) {
    low = 0;
    high = 255;
  }
  const range = Math.max(1, high - low);
  // Light text on a dark label becomes dark text on white.
  const invert = mean < 105;

  for (let i = 0; i < data.length; i += 4) {
    const stretched = Math.min(255, Math.max(0, ((data[i] - low) * 255) / range));
    const value = invert ? 255 - stretched : stretched;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    data[i + 3] = 255;
  }
}

function collectWordConfidences(blocks: OcrBlock[] | null | undefined): Record<string, number> {
  const map: Record<string, number> = {};
  if (!blocks) return map;
  for (const block of blocks) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          if (typeof word.confidence !== "number" || !Number.isFinite(word.confidence)) continue;
          const chunks =
            word.text
              .normalize("NFKD")
              .replace(/[\u0300-\u036f]/g, "")
              .toUpperCase()
              .replace(/[×✕]/g, "X")
              .match(/[A-Z0-9]+/g) ?? [];
          for (const chunk of chunks) {
            const previous = map[chunk];
            map[chunk] =
              typeof previous === "number" ? Math.max(previous, word.confidence) : word.confidence;
          }
        }
      }
    }
  }
  return map;
}

/**
 * Read a size from the product photo entirely on this device using the bundled
 * free OCR assets. The returned result is filtered to the shared chart sizes.
 */
export async function scanProductSize(file: File, signal: AbortSignal): Promise<IntakeSizeResult> {
  if (signal.aborted) throw abortError();
  const image = await prepareProductImage(file);
  if (signal.aborted) throw abortError();

  const loaded = await import("tesseract.js");
  if (signal.aborted) throw abortError();
  const withDefault = loaded as unknown as TesseractModule & { default?: TesseractModule };
  const Tesseract = withDefault.default ?? withDefault;

  let worker: OcrWorker | null = null;
  let aborted = false;
  const stop = () => {
    aborted = true;
    const active = worker;
    worker = null;
    if (active) void active.terminate().catch(() => {});
  };
  signal.addEventListener("abort", stop, { once: true });

  try {
    worker = await Tesseract.createWorker("eng", undefined, {
      workerPath: "/ocr/worker.min.js",
      corePath: "/ocr",
      langPath: "/ocr",
      workerBlobURL: false,
    });
    if (aborted || signal.aborted) throw abortError();

    const { data } = await worker.recognize(image, {}, { text: true, blocks: true });
    if (aborted || signal.aborted) throw abortError();

    const wordConfidences = collectWordConfidences(data.blocks as OcrBlock[] | null);
    const detection = detectSize(data.text ?? "", {
      pageConfidence: data.confidence,
      wordConfidences,
    });
    return intakeSizeFromDetection(detection);
  } catch (error) {
    if (aborted || signal.aborted) throw abortError();
    throw error;
  } finally {
    signal.removeEventListener("abort", stop);
    const active = worker;
    worker = null;
    if (active) void active.terminate().catch(() => {});
  }
}
