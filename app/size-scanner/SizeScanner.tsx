"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import {

  detectSize,
  normalizeSizeToken,
  type SizeDetection,
} from "./sizeUtils";

import { sizes } from "@/lib/sizeChart";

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

export interface SizeScannerProps {
  /** Called only after staff confirm a normalized size (e.g. "XL", "42", "W32 L34"). */
  onConfirm: (size: string) => void;
  className?: string;
}

const MAX_IMAGE_BYTES = 24 * 1024 * 1024;
const MAX_OCR_SIDE = 1600;

function friendlyStatus(status: string): string {
  switch (status) {
    case "loading tesseract core":
      return "Loading OCR engine…";
    case "initializing tesseract":
      return "Starting OCR engine…";
    case "loading language traineddata":
      return "Loading English OCR data…";
    case "initializing api":
      return "Preparing OCR engine…";
    case "recognizing text":
      return "Reading the size tag…";
    default:
      return status ? `Reading size tag (${status})…` : "Reading the size tag…";
  }
}

/** Convert a tag photo to a smaller, contrast-stretched grayscale image for OCR. */
async function prepareTagImage(file: File): Promise<string> {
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

export default function SizeScanner({ onConfirm, className = "" }: SizeScannerProps) {
  const [previewUrl, setPreviewUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [detection, setDetection] = useState<SizeDetection | null>(null);
  const [chosen, setChosen] = useState("");
  const [confirmed, setConfirmed] = useState("");

  const inputId = useId();
  const runRef = useRef(0);
  const workerRef = useRef<OcrWorker | null>(null);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(
    () => () => {
      runRef.current += 1;
      const worker = workerRef.current;
      workerRef.current = null;
      if (worker) void worker.terminate().catch(() => {});
    },
    [],
  );

  const token = normalizeSizeToken(chosen);
  const normalizedChosen = token && sizes.includes(token) ? token : null;

  function cancel() {
    runRef.current += 1;
    const worker = workerRef.current;
    workerRef.current = null;
    if (worker) void worker.terminate().catch(() => {});
    setBusy(false);
    setProgress(null);
    setStatus("");
    setError("Scan cancelled. You can type the size manually or try again.");
  }

  function choose(value: string) {
    setChosen(value);
    setConfirmed("");
  }

  function confirmSize() {
    if (busy) return;
    const normalized = normalizedChosen;
    if (!normalized) return;
    setChosen(normalized);
    setConfirmed(normalized);
    onConfirm(normalized);
  }

  async function scanFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Choose a photo smaller than 24 MB.");
      return;
    }

    const run = runRef.current + 1;
    runRef.current = run;
    const previousWorker = workerRef.current;
    workerRef.current = null;
    if (previousWorker) void previousWorker.terminate().catch(() => {});

    setDetection(null);
    setChosen("");
    setConfirmed("");
    setError("");
    setPreviewUrl(URL.createObjectURL(file));
    setBusy(true);
    setProgress(null);
    setStatus("Preparing photo…");

    let worker: OcrWorker | null = null;
    try {
      const image = await prepareTagImage(file);
      if (runRef.current !== run) return;

      setStatus("Loading free on-device OCR…");
      const loaded = await import("tesseract.js");
      if (runRef.current !== run) return;
      const withDefault = loaded as unknown as TesseractModule & { default?: TesseractModule };
      const Tesseract = withDefault.default ?? withDefault;

      worker = await Tesseract.createWorker("eng", undefined, {
        workerPath: "/ocr/worker.min.js",
        corePath: "/ocr",
        langPath: "/ocr",
        workerBlobURL: false,
        logger: (message) => {
          if (runRef.current !== run) return;
          if (message.status) setStatus(friendlyStatus(message.status));
          if (typeof message.progress === "number" && Number.isFinite(message.progress)) {
            setProgress(Math.min(1, Math.max(0, message.progress)));
          }
        },
      });
      if (runRef.current !== run) return;
      workerRef.current = worker;

      setStatus("Reading the size tag…");
      setProgress(null);
      const { data } = await worker.recognize(image, {}, { text: true, blocks: true });
      if (runRef.current !== run) return;

      const wordConfidences = collectWordConfidences(data.blocks as OcrBlock[] | null);
      const result = detectSize(data.text ?? "", {
        pageConfidence: data.confidence,
        wordConfidences,
      });
      setDetection(result);
      setChosen(result.status === "confident" && result.best ? result.best.size : "");
    } catch (caught) {
      if (runRef.current !== run) return;
      const detail = caught instanceof Error && caught.message ? ` ${caught.message}` : "";
      setError(`Could not read the tag.${detail} Try a sharper photo or type the size.`);
    } finally {
      if (worker) {
        if (workerRef.current === worker) workerRef.current = null;
        void worker.terminate().catch(() => {});
      }
      if (runRef.current === run) {
        setBusy(false);
        setProgress(null);
        setStatus("");
      }
    }
  }

  return (
    <section
      className={`space-y-4 rounded-2xl border border-stone-300 bg-white p-4 text-stone-900 ${className}`}
    >
      <header className="space-y-1">
        <p className="text-xs font-bold tracking-widest text-teal-800">SIZE TAG SCANNER</p>
        <h2 className="text-xl font-bold">Read the clothing size tag</h2>
        <p className="text-sm text-stone-600">
          Use a clear photo of the tag. Confirm a size from XXS to XXL. The tag photo stays on this device.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-2">
        {[
          { label: "Scan size tag", capture: "environment" as const },
          { label: "Choose tag photo", capture: undefined },
        ].map(({ label, capture }) => (
          <label
            key={label}
            className={`cursor-pointer rounded-xl border border-teal-800 bg-teal-50 px-3 py-3 text-center text-sm font-bold text-teal-950 focus-within:ring-2 focus-within:ring-teal-700 ${
              busy ? "pointer-events-none opacity-50" : ""
            }`}
          >
            {label}
            <input
              type="file"
              accept="image/*"
              capture={capture}
              className="sr-only"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void scanFile(file);
              }}
            />
          </label>
        ))}
      </div>

      <p className="text-xs text-stone-600">
        The first scan loads about 7 MB of OCR data and caches it on this device. No paid APIs,
        no uploads, and this photo stays separate from the product photo.
      </p>

      {previewUrl && (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-50">
          <Image
            unoptimized
            src={previewUrl}
            alt="Selected clothing size tag photo"
            width={480}
            height={320}
            className="h-44 w-full object-contain"
          />
        </div>
      )}

      {busy && (
        <div role="status" aria-live="polite" className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-sm font-semibold">
            <span>{status || "Reading the size tag…"}</span>
            <button type="button" onClick={cancel} className="shrink-0 underline">
              Cancel
            </button>
          </div>
          <div
            className="h-2 overflow-hidden rounded-full bg-stone-200"
            role="progressbar"
            aria-label="OCR progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress === null ? undefined : Math.round(progress * 100)}
          >
            <div
              className={
                progress === null
                  ? "h-full w-1/4 animate-pulse rounded-full bg-teal-600"
                  : "h-full rounded-full bg-teal-700 transition-[width]"
              }
              style={
                progress === null
                  ? undefined
                  : { width: `${Math.max(4, Math.round(progress * 100))}%` }
              }
            />
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {detection && (
        <div
          className={`space-y-3 rounded-xl border p-3 ${
            detection.status === "confident"
              ? "border-teal-700 bg-teal-50"
              : "border-amber-300 bg-amber-50"
          }`}
        >
          {detection.status === "confident" && detection.best ? (
            <div aria-live="polite">
              <p className="text-xs font-bold uppercase tracking-wide text-teal-700">
                Detected size
              </p>
              <p className="text-4xl font-bold text-teal-950">{detection.best.size}</p>
              <p className="text-sm text-stone-600">
                {detection.best.confidence}% OCR confidence
                {detection.best.raw !== detection.best.size
                  ? ` · read “${detection.best.raw}”`
                  : ""}
              </p>
            </div>
          ) : detection.status === "ambiguous" ? (
            <div aria-live="polite">
              <p className="font-bold text-amber-900">Multiple sizes found</p>
              <p className="text-sm text-stone-700">
                Check the tag and pick the right size or type it below.
              </p>
            </div>
          ) : detection.status === "uncertain" ? (
            <div aria-live="polite">
              <p className="font-bold text-amber-900">Size not certain</p>
              <p className="text-sm text-stone-700">
                {detection.best
                  ? `Closest read: ${detection.best.size} (${detection.best.confidence}% confidence). `
                  : ""}
                Check the tag and pick or type the size to confirm.
              </p>
            </div>
          ) : (
            <div aria-live="polite">
              <p className="font-bold text-amber-900">No size recognized</p>
              <p className="text-sm text-stone-700">
                Make sure the size print is sharp and fills the photo, or type the size below.
              </p>
            </div>
          )}

          {detection.status !== "confident" && detection.candidates.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wide text-amber-900">
                Suggestions — tap to choose
              </p>
              <div className="flex flex-wrap gap-2">
                {detection.candidates.map((candidate) => {
                  const selected = normalizedChosen === candidate.size;
                  return (
                    <button
                      key={candidate.size}
                      type="button"
                      disabled={busy}
                      aria-pressed={selected}
                      onClick={() => choose(candidate.size)}
                      className={`rounded-full border px-3 py-2 text-sm font-bold disabled:opacity-50 ${
                        selected
                          ? "border-teal-900 bg-teal-900 text-white"
                          : "border-amber-400 bg-white text-stone-900"
                      }`}
                    >
                      {candidate.size}
                      <span
                        className={`ml-1 text-xs font-normal ${
                          selected ? "text-teal-100" : "text-stone-500"
                        }`}
                      >
                        {candidate.confidence}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <label className="text-sm font-bold" htmlFor={inputId}>
            Size
          </label>
          <span className="text-xs text-stone-500">Correct it or type what the tag says</span>
        </div>
        <input
          id={inputId}
          value={chosen}
          onChange={(event) => choose(event.target.value)}
          disabled={busy}
          placeholder="e.g. XL or 2XL"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className="block w-full rounded-xl border border-stone-300 bg-white px-3 py-3 text-base font-normal uppercase placeholder:normal-case focus:outline-teal-700 disabled:opacity-50"
        />
        <div className="grid grid-cols-4 gap-2">
          {sizes.map((size) => {
            const selected = normalizedChosen === size;
            return (
              <button
                key={size}
                type="button"
                disabled={busy}
                aria-pressed={selected}
                onClick={() => choose(size)}
                className={`rounded-lg border px-2 py-2 text-sm font-bold disabled:opacity-50 ${
                  selected
                    ? "border-teal-900 bg-teal-900 text-white"
                    : "border-stone-300 bg-stone-50 text-stone-900"
                }`}
              >
                {size}
              </button>
            );
          })}
        </div>
        {chosen.trim() !== "" && !normalizedChosen && (
          <p className="text-xs font-semibold text-amber-800">
            Outside the XXS–XXL chart. Verify the tag or measure the item before choosing a size.
          </p>
        )}
        <button
          type="button"
          onClick={confirmSize}
          disabled={busy || !normalizedChosen}
          className="w-full rounded-xl bg-teal-900 px-4 py-3 font-bold text-white disabled:opacity-50"
        >
          {normalizedChosen ? `Confirm ${normalizedChosen}` : "Confirm size"}
        </button>
        {confirmed && (
          <p role="status" className="text-center text-sm font-bold text-teal-700">
            Confirmed size: {confirmed}
          </p>
        )}
      </div>
    </section>
  );
}
