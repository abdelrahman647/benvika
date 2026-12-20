// Pure helpers that turn OCR text from a clothing tag into a confirmed size.
// Kept free of DOM/Tesseract imports so they can be unit tested.

export const LETTER_SIZES = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"] as const;

/** Minimum blended OCR confidence (0-100) before a read is treated as reliable. */
export const CONFIDENCE_THRESHOLD = 70;
/** Two different sizes closer than this in confidence are reported as ambiguous. */
export const AMBIGUITY_MARGIN = 10;

export const NUMERIC_SIZE_MIN = 34;
export const NUMERIC_SIZE_MAX = 62;
export const WAIST_MIN = 24;
export const WAIST_MAX = 48;
export const LENGTH_MIN = 24;
export const LENGTH_MAX = 44;

export type SizeFormat = "letter" | "numeric" | "waist-length";
export type DetectionStatus = "confident" | "uncertain" | "ambiguous" | "none";

export interface SizeCandidate {
  /** Canonical size, e.g. "XXL", "42", "W32 L34". */
  size: string;
  /** Text as read from the tag, e.g. "2XL", "32x34". */
  raw: string;
  format: SizeFormat;
  /** Blended OCR confidence, 0-100. */
  confidence: number;
  /** True when staff must confirm instead of trusting the automatic pick. */
  needsConfirmation: boolean;
}

export interface DetectOptions {
  /** Page-level OCR confidence (0-100) used when word confidences are unavailable. */
  pageConfidence?: number;
  /** Word confidence keyed by the word/token text, e.g. { M: 92, SIZE: 96 }. */
  wordConfidences?: Record<string, number>;
}

export interface SizeDetection {
  candidates: SizeCandidate[];
  best: SizeCandidate | null;
  status: DetectionStatus;
  needsConfirmation: boolean;
}

const LETTER_ALIASES: Record<string, string> = {
  XXS: "XXS",
  XS: "XS",
  S: "S",
  M: "M",
  L: "L",
  XL: "XL",
  XXL: "XXL",
  XXXL: "XXXL",
  "2XL": "XXL",
  "3XL": "XXXL",
};

// Tags that introduce the garment size, in several common languages.
const SIZE_LABELS = new Set([
  "SIZE", "SIZES", "SZ", "SIZ",
  "TAM", "TALLA", "TAMANHO",
  "TAILLE", "TAGLIA", "GROSSE", "MAAT",
  "WAIST",
  "EUR", "EU", "US", "UK", "IT", "FR", "DE", "ES", "NL", "JP", "BR", "CN", "MX", "CA", "AU",
]);

// Labels for reference numbers / product codes that must never become a size.
const CODE_WORDS = new Set([
  "RN", "STYLE", "STYL", "ST", "ART", "REF", "NO", "NUM", "NUMBER",
  "CODE", "SKU", "MODEL", "MOD", "PO", "LOT", "BATCH", "ITEM",
  "ORDER", "INVOICE", "INV", "PRODUCT", "PROD", "ISBN", "EAN", "UPC", "BARCODE",
]);

// Care/temperature vocabulary. Numbers next to these are washing instructions.
const TEMPERATURE_WORDS = new Set([
  "WASH", "WASHING", "MACHINE", "TEMP", "TEMPERATURE", "IRON", "IRONING",
  "DRY", "DRYING", "TUMBLE", "BLEACH",
]);
const TEMPERATURE_NEXT = new Set(["C", "F", "DEG", "DEGREES", "CELSIUS", "FAHRENHEIT"]);

// Measurement vocabulary. Numbers next to these are dimensions, not sizes.
const MEASUREMENT_WORDS = new Set([
  "LENGTH", "CHEST", "WIDTH", "HEIGHT", "SLEEVE", "SHOULDER",
  "INSEAM", "RISE", "BUST", "HIP", "HIPS", "FOOT",
]);
const UNIT_TOKENS = new Set([
  "CM", "MM", "IN", "INCH", "INCHES", "G", "GR", "KG", "ML", "OZ", "LBS",
]);

interface Token {
  text: string;
  start: number;
  end: number;
}

interface RawLine {
  text: string;
  tokens: Token[];
}

interface WaistMatch {
  start: number;
  end: number;
  raw: string;
  waist: number;
  length: number;
}

function normalizeText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[×✕]/g, "X")
    .replace(/[‐‑‒–—−]/g, "-");
}

function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(100, Math.max(0, value)));
}

function formatWaistLength(waist: number, length: number): string | null {
  if (waist < WAIST_MIN || waist > WAIST_MAX) return null;
  if (length < LENGTH_MIN || length > LENGTH_MAX) return null;
  return `W${String(waist).padStart(2, "0")} L${String(length).padStart(2, "0")}`;
}

/**
 * Normalize a single size entered by staff or read from a tag.
 * Returns null when the value is not a supported clothing size.
 */
export function normalizeSizeToken(input: string): string | null {
  if (typeof input !== "string") return null;
  const value = normalizeText(input)
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^[.,:;]+|[.,:;]+$/g, "");
  if (!value) return null;

  const letter = LETTER_ALIASES[value];
  if (letter) return letter;

  if (/^\d{2}$/.test(value)) {
    const numeric = Number(value);
    return numeric >= NUMERIC_SIZE_MIN && numeric <= NUMERIC_SIZE_MAX ? value : null;
  }

  const labeledWaist = /^W\s*[:.]?\s*(\d{2})\s*(?:[\/-]\s*)?L\s*[:.]?\s*(\d{2})$/.exec(value);
  if (labeledWaist) {
    return formatWaistLength(Number(labeledWaist[1]), Number(labeledWaist[2]));
  }

  const waistByLength = /^(\d{2})\s*X\s*(\d{2})$/.exec(value);
  if (waistByLength) {
    return formatWaistLength(Number(waistByLength[1]), Number(waistByLength[2]));
  }

  return null;
}

function tokenize(text: string): RawLine[] {
  return text.split(/\r?\n/).map((line) => {
    const tokens: Token[] = [];
    const re = /[A-Z0-9]+/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(line))) {
      tokens.push({ text: match[0], start: match.index, end: match.index + match[0].length });
    }
    return { text: line, tokens };
  });
}

function buildConfidenceMap(wordConfidences?: Record<string, number>): Map<string, number> {
  const map = new Map<string, number>();
  if (!wordConfidences) return map;
  for (const [key, value] of Object.entries(wordConfidences)) {
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    const chunks = normalizeText(key).match(/[A-Z0-9]+/g) ?? [];
    for (const chunk of chunks) {
      const current = map.get(chunk);
      if (current === undefined || value > current) map.set(chunk, value);
    }
  }
  return map;
}

function baseConfidence(
  keys: string[],
  confidenceMap: Map<string, number>,
  pageConfidence?: number,
): number {
  const values: number[] = [];
  for (const key of keys) {
    const value = confidenceMap.get(key);
    if (value !== undefined && Number.isFinite(value)) values.push(value);
  }
  if (values.length > 0) {
    return clampConfidence(values.reduce((total, value) => total + value, 0) / values.length);
  }
  if (typeof pageConfidence === "number" && Number.isFinite(pageConfidence)) {
    return clampConfidence(pageConfidence);
  }
  return 100;
}

/**
 * Significant tokens before a token: nearest same-line words, plus the last word of
 * the previous non-empty line when the token starts its line (e.g. "SIZE\n42").
 */
function contextTokens(
  lines: RawLine[],
  lineIndex: number,
  tokenIndex: number,
  count: number,
): string[] {
  const tokens = lines[lineIndex].tokens;
  const result: string[] = [];
  for (let i = tokenIndex - 1; i >= 0 && result.length < count; i -= 1) {
    result.push(tokens[i].text);
  }
  if (tokenIndex === 0) {
    for (let li = lineIndex - 1; li >= 0; li -= 1) {
      const above = lines[li].tokens;
      if (above.length) {
        result.push(above[above.length - 1].text);
        break;
      }
    }
  }
  return result;
}

function matchWaistLengths(line: string): WaistMatch[] {
  const matches: WaistMatch[] = [];
  const patterns = [
    /\bW\s*[:.]?\s*(\d{2})\s*(?:[\/-]\s*)?L\s*[:.]?\s*(\d{2})\b/g,
    /\b(\d{2})\s*X\s*(\d{2})\b/g,
  ];
  for (const re of patterns) {
    let match: RegExpExecArray | null;
    while ((match = re.exec(line))) {
      matches.push({
        start: match.index,
        end: match.index + match[0].length,
        raw: match[0].trim(),
        waist: Number(match[1]),
        length: Number(match[2]),
      });
    }
  }
  return matches.sort((a, b) => a.start - b.start);
}

function isExcludedNumeric(
  line: RawLine,
  token: Token,
  previous: string[],
  next: Token | undefined,
): boolean {
  const before = line.text.slice(0, token.start).replace(/\s+$/, "");
  const after = line.text.slice(token.end);

  // Percentages, temperature marks and decimals are not sizes.
  if (/^\s*[%°]/.test(after)) return true;
  if (/^[.,]\d/.test(after)) return true;
  if (/[0-9][.,]$/.test(before)) return true;
  if (before.endsWith("#")) return true;

  if (next) {
    if (TEMPERATURE_NEXT.has(next.text) || UNIT_TOKENS.has(next.text)) return true;
  }
  return previous.some(
    (word) =>
      TEMPERATURE_WORDS.has(word) ||
      MEASUREMENT_WORDS.has(word) ||
      CODE_WORDS.has(word),
  );
}

/**
 * Extract size candidates with confidence scores and sensitivity flags.
 * Sorted by confidence (highest first).
 */
export function extractSizeCandidates(text: string, options: DetectOptions = {}): SizeCandidate[] {
  if (typeof text !== "string" || !text.trim()) return [];

  const normalized = normalizeText(text);
  const lines = tokenize(normalized);
  const confidenceMap = buildConfidenceMap(options.wordConfidences);
  const all: SizeCandidate[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (!line.tokens.length) continue;
    const lineCandidates: SizeCandidate[] = [];
    const consumed: Array<{ start: number; end: number }> = [];

    // Waist/length pairs first (W32 L34, 32x34), then skip their tokens below.
    let lastConsumedEnd = -1;
    for (const match of matchWaistLengths(line.text)) {
      if (match.start < lastConsumedEnd) continue;
      lastConsumedEnd = match.end;
      consumed.push({ start: match.start, end: match.end });

      const next = line.tokens.find((candidate) => candidate.start >= match.end);
      if (next && (UNIT_TOKENS.has(next.text) || TEMPERATURE_NEXT.has(next.text))) continue;
      const before = line.tokens
        .filter((candidate) => candidate.end <= match.start)
        .slice(-2)
        .map((candidate) => candidate.text);
      if (before.some((word) => MEASUREMENT_WORDS.has(word) || CODE_WORDS.has(word))) continue;

      const size = formatWaistLength(match.waist, match.length);
      if (!size) continue;
      const keys = match.raw.match(/[A-Z0-9]+/g) ?? [];
      const confidence = baseConfidence(keys, confidenceMap, options.pageConfidence);
      lineCandidates.push({
        size,
        raw: match.raw,
        format: "waist-length",
        confidence,
        needsConfirmation: confidence < CONFIDENCE_THRESHOLD,
      });
    }

    for (let tokenIndex = 0; tokenIndex < line.tokens.length; tokenIndex += 1) {
      const token = line.tokens[tokenIndex];
      if (consumed.some((span) => token.start < span.end && token.end > span.start)) continue;

      const letter = LETTER_ALIASES[token.text];
      if (letter) {
        const previous = contextTokens(lines, lineIndex, tokenIndex, 3);
        const labeled = previous.some((word) => SIZE_LABELS.has(word));
        const standalone = line.tokens.length === 1;
        const inline = !labeled && !standalone;
        const base = baseConfidence([token.text], confidenceMap, options.pageConfidence);
        const penalty = inline ? (token.text.length === 1 ? 25 : 15) : 0;
        const confidence = clampConfidence(base - penalty);
        lineCandidates.push({
          size: letter,
          raw: token.text,
          format: "letter",
          confidence,
          needsConfirmation: inline || confidence < CONFIDENCE_THRESHOLD,
        });
        continue;
      }

      if (!/^\d{2}$/.test(token.text)) continue;
      const numeric = Number(token.text);
      if (numeric < NUMERIC_SIZE_MIN || numeric > NUMERIC_SIZE_MAX) continue;

      const previous = contextTokens(lines, lineIndex, tokenIndex, 2);
      const next = line.tokens[tokenIndex + 1];
      if (isExcludedNumeric(line, token, previous, next)) continue;

      const labeled = previous.some((word) => SIZE_LABELS.has(word));
      const standalone = line.tokens.length === 1;
      const base = baseConfidence([token.text], confidenceMap, options.pageConfidence);
      if (labeled) {
        lineCandidates.push({
          size: token.text,
          raw: token.text,
          format: "numeric",
          confidence: base,
          needsConfirmation: base < CONFIDENCE_THRESHOLD,
        });
      } else {
        // A bare two-digit number could be a code or measurement; make staff confirm it.
        lineCandidates.push({
          size: token.text,
          raw: token.text,
          format: "numeric",
          confidence: clampConfidence(base - (standalone ? 10 : 20)),
          needsConfirmation: true,
        });
      }
    }

    // Several different sizes on the same line (e.g. "SIZE: M / L / XL") always need a manual pick.
    if (new Set(lineCandidates.map((candidate) => candidate.size)).size > 1) {
      for (const candidate of lineCandidates) candidate.needsConfirmation = true;
    }
    all.push(...lineCandidates);
  }

  const merged = new Map<string, SizeCandidate>();
  for (const candidate of all) {
    const existing = merged.get(candidate.size);
    if (!existing) {
      merged.set(candidate.size, candidate);
      continue;
    }
    const better =
      candidate.confidence > existing.confidence ||
      (candidate.confidence === existing.confidence &&
        existing.needsConfirmation &&
        !candidate.needsConfirmation);
    if (better) merged.set(candidate.size, candidate);
  }

  return Array.from(merged.values()).sort((a, b) => b.confidence - a.confidence);
}

/** Detect the best size and whether it is safe to treat as automatic. */
export function detectSize(text: string, options: DetectOptions = {}): SizeDetection {
  const candidates = extractSizeCandidates(text, options);
  if (candidates.length === 0) {
    return { candidates, best: null, status: "none", needsConfirmation: true };
  }

  const best = candidates[0];
  const runnerUp = candidates[1];
  const ambiguous =
    runnerUp !== undefined && best.confidence - runnerUp.confidence < AMBIGUITY_MARGIN;

  let status: DetectionStatus;
  if (ambiguous) status = "ambiguous";
  else if (best.needsConfirmation) status = "uncertain";
  else status = "confident";

  return {
    candidates,
    best,
    status,
    needsConfirmation: status !== "confident",
  };
}
