import { describe, expect, it } from "vitest";
import { fitSuggestion, shouldAutoFillFit } from "./fitSize";

describe("fitSuggestion", () => {
  it("returns nothing without complete measurements", () => {
    expect(fitSuggestion()).toEqual({ auto: null, options: [] });
    expect(fitSuggestion({ width: 52, length: Number.NaN })).toEqual({
      auto: null,
      options: [],
    });
    expect(fitSuggestion(null, { width: 46, length: 69 })).toMatchObject({ auto: "S" });
  });

  it("fills a unique chart size from the item's own measurements", () => {
    // M: 52 x 70 (within 2 cm width / 1 cm length)
    expect(fitSuggestion({ width: 53, length: 71 })).toEqual({
      auto: "M",
      options: ["M"],
    });
    // L: 56 x 72
    expect(fitSuggestion({ width: 57, length: 73 })).toEqual({
      auto: "L",
      options: ["L"],
    });
  });

  it("falls back to the customer's preferred top when the item is unmeasured", () => {
    const result = fitSuggestion(null, { width: 46, length: 69 });
    expect(result.auto).toBe("S");
  });

  it("prefers the item's measurements over the preferred top", () => {
    const result = fitSuggestion(
      { width: 57, length: 73 }, // L
      { width: 46, length: 69 }, // S
    );
    expect(result.auto).toBe("L");
  });

  it("does not auto-fill a tie, but offers every matching size to tap", () => {
    expect(fitSuggestion({ width: 54, length: 71 })).toEqual({ auto: null, options: ["M", "L"] });
    // 50 x 69 sits between S (48 x 68) and M (52 x 70).
    const result = fitSuggestion({ width: 50, length: 69 });
    expect(result.auto).toBeNull();
    expect(result.options).toContain("S");
    expect(result.options).toContain("M");
    expect(result.options.length).toBe(2);
  });

  it("finds no size outside the chart grading", () => {
    expect(fitSuggestion({ width: 52, length: 74 })).toEqual({
      auto: null,
      options: [],
    });
  });
});

describe("shouldAutoFillFit", () => {
  const unique = { auto: "M", options: ["M"] };
  const tie = { auto: null, options: ["S", "M"] };

  it("fills only an unambiguous suggestion on an untouched piece", () => {
    expect(shouldAutoFillFit(unique, { size: "", manual: false })).toBe(true);
    expect(shouldAutoFillFit(tie, { size: "", manual: false })).toBe(false);
  });

  it("never fills over a manual choice or a filled size", () => {
    expect(shouldAutoFillFit(unique, { size: "M", manual: false })).toBe(false);
    expect(shouldAutoFillFit(unique, { size: "", manual: true })).toBe(false);
    expect(shouldAutoFillFit(unique, { size: "L", manual: true })).toBe(false);
  });
});
