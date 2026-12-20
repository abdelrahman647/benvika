// Automatic size detection from the "Check fit" measurements.
//
// When the tag cannot be read from the photo, the closest chart size is
// derived from the flat measurements instead (the item's own width/length
// first, the customer's preferred top as a fallback). A unique match may be
// filled in automatically; an ambiguous match only becomes tap-to-confirm
// options. A seller's manual choice is never overwritten.

import { closestSizes } from "../../lib/sizeChart";

export interface FitMeasurement {
  /** Chest width / armpit to armpit, cm. */
  width: number;
  /** Shoulder to hem, cm. */
  length: number;
}

export interface FitSuggestion {
  /** A single chart size safe to auto-fill, or null when ambiguous. */
  auto: string | null;
  /** Every matching chart size, best first (tap-to-confirm options). */
  options: string[];
}

/**
 * Chart size from flat measurements. The item's own measurements are the
 * strongest reference; the customer's preferred top is a fallback.
 */
export function fitSuggestion(
  item?: FitMeasurement | null,
  preferred?: FitMeasurement | null,
): FitSuggestion {
  const source = item ?? preferred;
  if (!source || !Number.isFinite(source.width) || !Number.isFinite(source.length)) {
    return { auto: null, options: [] };
  }
  const matches = closestSizes(source.width, source.length);
  if (matches.length === 0) return { auto: null, options: [] };

  // Chart grading is 4 cm width / 2 cm length per step, so half a step in
  // either direction is one distance unit. Two sizes within half a unit of
  // each other are a tie the seller must settle.
  const scored = matches.map((row) => ({
    size: row.size,
    d:
      Math.abs(row.chestWidthCm - source.width) / 2 +
      Math.abs(row.lengthCm - source.length),
  }));
  scored.sort((a, b) => a.d - b.d);
  const [best, second] = scored;
  if (second && second.d - best.d < 0.5) {
    return { auto: null, options: scored.map((s) => s.size) };
  }
  return { auto: best.size, options: scored.map((s) => s.size) };
}

export interface FitChoiceState {
  /** Current size value for the piece. */
  size: string;
  /** True when the seller chose the size manually (including clearing it). */
  manual: boolean;
}

/**
 * A measurement suggestion fills the size field only when it is unambiguous
 * and the seller has not made a choice on this piece yet.
 */
export function shouldAutoFillFit(
  suggestion: FitSuggestion,
  state: FitChoiceState,
): boolean {
  return suggestion.auto !== null && !state.manual && state.size.trim() === "";
}
