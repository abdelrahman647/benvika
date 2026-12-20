import { describe, expect, it } from "vitest";
import {
  AMBIGUITY_MARGIN,
  CONFIDENCE_THRESHOLD,
  LETTER_SIZES,
  detectSize,
  extractSizeCandidates,
  normalizeSizeToken,
} from "./sizeUtils";

describe("normalizeSizeToken", () => {
  it("accepts every canonical letter size regardless of case", () => {
    for (const size of LETTER_SIZES) {
      expect(normalizeSizeToken(size)).toBe(size);
      expect(normalizeSizeToken(size.toLowerCase())).toBe(size);
      expect(normalizeSizeToken(`  ${size.toLowerCase()} `)).toBe(size);
    }
  });

  it("normalizes 2XL and 3XL to XXL and XXXL", () => {
    expect(normalizeSizeToken("2XL")).toBe("XXL");
    expect(normalizeSizeToken("2xl")).toBe("XXL");
    expect(normalizeSizeToken("3XL")).toBe("XXXL");
    expect(normalizeSizeToken("3xl")).toBe("XXXL");
  });

  it("accepts numeric sizes from 34 to 62 and rejects values outside the range", () => {
    expect(normalizeSizeToken("34")).toBe("34");
    expect(normalizeSizeToken("42")).toBe("42");
    expect(normalizeSizeToken("62")).toBe("62");
    expect(normalizeSizeToken("33")).toBeNull();
    expect(normalizeSizeToken("63")).toBeNull();
    expect(normalizeSizeToken("4")).toBeNull();
    expect(normalizeSizeToken("042")).toBeNull();
  });

  it("normalizes waist/length formats to W## L##", () => {
    expect(normalizeSizeToken("W32 L34")).toBe("W32 L34");
    expect(normalizeSizeToken("w32 l34")).toBe("W32 L34");
    expect(normalizeSizeToken("W32L34")).toBe("W32 L34");
    expect(normalizeSizeToken("W 32 L 34")).toBe("W32 L34");
    expect(normalizeSizeToken("W32/L34")).toBe("W32 L34");
    expect(normalizeSizeToken("W32-L34")).toBe("W32 L34");
    expect(normalizeSizeToken("32x34")).toBe("W32 L34");
    expect(normalizeSizeToken("32 X 34")).toBe("W32 L34");
    expect(normalizeSizeToken("32×34")).toBe("W32 L34");
  });

  it("rejects unsupported or malformed sizes", () => {
    expect(normalizeSizeToken("")).toBeNull();
    expect(normalizeSizeToken("   ")).toBeNull();
    expect(normalizeSizeToken("4XL")).toBeNull();
    expect(normalizeSizeToken("2XS")).toBeNull();
    expect(normalizeSizeToken("FREE")).toBeNull();
    expect(normalizeSizeToken("S/M")).toBeNull();
    expect(normalizeSizeToken("SIZE: M")).toBeNull();
    expect(normalizeSizeToken("34.5")).toBeNull();
    expect(normalizeSizeToken("W50 L34")).toBeNull();
    expect(normalizeSizeToken("W23 L30")).toBeNull();
    expect(normalizeSizeToken("32x50")).toBeNull();
    expect(normalizeSizeToken("W32 L20")).toBeNull();
  });
});

describe("detectSize: common tags", () => {
  it("reads a labelled letter size", () => {
    const result = detectSize("SIZE: M");
    expect(result.status).toBe("confident");
    expect(result.needsConfirmation).toBe(false);
    expect(result.best).toMatchObject({
      size: "M",
      raw: "M",
      format: "letter",
      confidence: 100,
      needsConfirmation: false,
    });
  });

  it("reads labelled sizes in lowercase and normalizes 2XL/3XL", () => {
    expect(detectSize("size: xl").best?.size).toBe("XL");

    const twoXl = detectSize("SIZE: 2XL");
    expect(twoXl.status).toBe("confident");
    expect(twoXl.best).toMatchObject({ size: "XXL", raw: "2XL", format: "letter" });

    const threeXl = detectSize("size: 3xl");
    expect(threeXl.status).toBe("confident");
    expect(threeXl.best).toMatchObject({ size: "XXXL", raw: "3XL", format: "letter" });
  });

  it("recognizes every letter size when labelled", () => {
    for (const size of LETTER_SIZES) {
      const result = detectSize(`SIZE ${size}`);
      expect(result.status).toBe("confident");
      expect(result.best?.size).toBe(size);
    }
  });

  it("trusts a letter size alone on its own line", () => {
    const result = detectSize("WEKALA\nM\n100% COTTON");
    expect(result.status).toBe("confident");
    expect(result.best?.size).toBe("M");
  });

  it("recognizes numeric sizes 34-62 when labelled", () => {
    for (const size of ["34", "40", "42", "48", "62"]) {
      const result = detectSize(`SIZE ${size}`);
      expect(result.status).toBe("confident");
      expect(result.best).toMatchObject({ size, format: "numeric" });
    }
  });

  it("accepts regional size labels", () => {
    expect(detectSize("EUR 42").best?.size).toBe("42");
    expect(detectSize("US 36").best?.size).toBe("36");
    expect(detectSize("UK 40").best?.size).toBe("40");
    expect(detectSize("IT 46").best?.size).toBe("46");
    expect(detectSize("TAM 38").best?.size).toBe("38");
    expect(detectSize("TALLA 40").best?.size).toBe("40");
    expect(detectSize("TAILLE 44").best?.size).toBe("44");
    expect(detectSize("WAIST 36").best?.size).toBe("36");
  });

  it("finds a numeric size when the label is on the line above", () => {
    const result = detectSize("SIZE\n42");
    expect(result.status).toBe("confident");
    expect(result.best).toMatchObject({ size: "42", format: "numeric" });
  });

  it("recognizes waist/length pairs", () => {
    const labeled = detectSize("W32 L34");
    expect(labeled.status).toBe("confident");
    expect(labeled.best).toMatchObject({
      size: "W32 L34",
      format: "waist-length",
      confidence: 100,
    });

    const spaced = detectSize("W 32 L 34");
    expect(spaced.status).toBe("confident");
    expect(spaced.best?.size).toBe("W32 L34");
  });

  it("recognizes 32x34 as waist/length and does not also read 34 as a numeric size", () => {
    const result = detectSize("32x34");
    expect(result.status).toBe("confident");
    expect(result.best).toMatchObject({ size: "W32 L34", raw: "32X34", format: "waist-length" });
    expect(result.candidates.map((candidate) => candidate.size)).toEqual(["W32 L34"]);
  });

  it("deduplicates equivalent spellings of the same size", () => {
    const result = detectSize("SIZE 2XL XXL");
    expect(result.status).toBe("confident");
    expect(result.candidates).toHaveLength(1);
    expect(result.best).toMatchObject({ size: "XXL", raw: "2XL" });
  });

  it("merges duplicate sizes and keeps the higher confidence", () => {
    const result = detectSize("SIZE M\nM", { wordConfidences: { M: 85 } });
    expect(result.candidates).toHaveLength(1);
    expect(result.best?.size).toBe("M");
    expect(result.status).toBe("confident");
  });
});

describe("detectSize: care labels, composition and reference codes", () => {
  it("ignores washing temperatures, percentages and material text", () => {
    const result = detectSize(
      "SIZE: L\n100% COTTON\n40°C MACHINE WASH\n60% POLYESTER 40% COTTON",
    );
    expect(result.candidates.map((candidate) => candidate.size)).toEqual(["L"]);
    expect(result.status).toBe("confident");
  });

  it("ignores numbers next to temperature words and marks", () => {
    expect(detectSize("MACHINE WASH 40").status).toBe("none");
    expect(detectSize("WASH AT 40").status).toBe("none");
    expect(detectSize("40 DEGREES").status).toBe("none");
    expect(detectSize("40°C").status).toBe("none");
    expect(detectSize("40 C").status).toBe("none");
    expect(detectSize("IRON 40").status).toBe("none");
    expect(detectSize("TUMBLE DRY 60").status).toBe("none");
    expect(detectSize("60% COTTON 40% POLYESTER").status).toBe("none");
  });

  it("ignores measurements with units", () => {
    expect(detectSize("40 CM").status).toBe("none");
    expect(detectSize("LENGTH 42").status).toBe("none");
    expect(detectSize("CHEST 56").status).toBe("none");
    expect(detectSize("42 X 34 CM").status).toBe("none");
  });

  it("ignores RN, STYLE, ART, REF, PO and other reference codes", () => {
    const tag = [
      "RN 123456",
      "STYLE 42",
      "ART NO 34",
      "REF 56",
      "PO 62",
      "#40",
      "# 44",
      "CODE 38",
      "MODEL 40",
      "LOT 36",
      "SKU 42",
      "ITEM 48",
      "ST-42",
      "SIZE M",
    ].join("\n");
    const result = detectSize(tag);
    expect(result.candidates.map((candidate) => candidate.size)).toEqual(["M"]);
    expect(result.status).toBe("confident");
  });

  it("ignores invalid numeric sizes", () => {
    expect(detectSize("SIZE 33").status).toBe("none");
    expect(detectSize("SIZE 63").status).toBe("none");
    expect(detectSize("SIZE 100").status).toBe("none");
    expect(detectSize("SIZE 4").status).toBe("none");
    expect(detectSize("SIZE 12").status).toBe("none");
  });

  it("still finds the real size beside a care label", () => {
    const tag = [
      "WEKALA",
      "SIZE: XL",
      "100% COTTON",
      "MACHINE WASH 30°C",
      "DO NOT BLEACH",
      "RN 123456",
      "STYLE 42",
    ].join("\n");
    const result = detectSize(tag);
    expect(result.status).toBe("confident");
    expect(result.best?.size).toBe("XL");
  });
});

describe("detectSize: uncertainty and ambiguity", () => {
  it("never trusts a bare numeric size without manual confirmation", () => {
    const standalone = detectSize("42");
    expect(standalone.status).toBe("uncertain");
    expect(standalone.needsConfirmation).toBe(true);
    expect(standalone.best).toMatchObject({
      size: "42",
      format: "numeric",
      confidence: 90,
      needsConfirmation: true,
    });

    const inline = detectSize("FITS 42");
    expect(inline.status).toBe("uncertain");
    expect(inline.best).toMatchObject({ size: "42", confidence: 80, needsConfirmation: true });
  });

  it("marks inline single-letter sizes as needing confirmation even at high OCR confidence", () => {
    const result = detectSize("MADE IN EGYPT M");
    expect(result.status).toBe("uncertain");
    expect(result.best).toMatchObject({ size: "M", confidence: 75, needsConfirmation: true });
  });

  it("marks inline multi-letter sizes as needing confirmation", () => {
    const result = detectSize("TOP XL QUALITY");
    expect(result.status).toBe("uncertain");
    expect(result.best).toMatchObject({ size: "XL", confidence: 85, needsConfirmation: true });
  });

  it("reports ambiguity when several sizes appear with similar confidence", () => {
    const result = detectSize("SIZE M\nSIZE L");
    expect(result.status).toBe("ambiguous");
    expect(result.needsConfirmation).toBe(true);
    expect(result.candidates.map((candidate) => candidate.size)).toEqual(["M", "L"]);
  });

  it("treats same-line size lists such as SIZE: M / L / XL as ambiguous", () => {
    const result = detectSize("SIZE: M / L / XL");
    expect(result.status).toBe("ambiguous");
    expect(result.needsConfirmation).toBe(true);
    expect(result.candidates.map((candidate) => candidate.size)).toEqual(["M", "L", "XL"]);
    expect(result.candidates.every((candidate) => candidate.needsConfirmation)).toBe(true);
  });

  it("is ambiguous when two sizes differ by less than the ambiguity margin", () => {
    expect(AMBIGUITY_MARGIN).toBe(10);
    const close = detectSize("SIZE M\nSIZE L", { wordConfidences: { M: 90, L: 83 } });
    expect(close.status).toBe("ambiguous");
    expect(close.needsConfirmation).toBe(true);
  });

  it("picks the clear winner when the runner-up is well behind", () => {
    const result = detectSize("SIZE M\nSIZE L", { wordConfidences: { M: 92, L: 60 } });
    expect(result.status).toBe("confident");
    expect(result.best?.size).toBe("M");
    expect(result.candidates.map((candidate) => candidate.size)).toEqual(["M", "L"]);
    expect(result.candidates[1].needsConfirmation).toBe(true);
  });

  it("requires confirmation when a labelled size shares a line with another candidate", () => {
    const result = detectSize("SIZE M FITS 38");
    expect(result.status).toBe("uncertain");
    expect(result.needsConfirmation).toBe(true);
    expect(result.best?.size).toBe("M");
    expect(result.best?.needsConfirmation).toBe(true);
    expect(result.candidates.map((candidate) => candidate.size)).toEqual(["M", "38"]);
  });

  it("returns none when no size is present", () => {
    const result = detectSize("100% COTTON\nMADE IN EGYPT");
    expect(result.status).toBe("none");
    expect(result.best).toBeNull();
    expect(result.needsConfirmation).toBe(true);
    expect(extractSizeCandidates("")).toEqual([]);
  });
});

describe("detectSize: OCR confidence blending", () => {
  it("uses word confidence when available", () => {
    const result = detectSize("SIZE M", { wordConfidences: { M: 92, SIZE: 99 } });
    expect(result.status).toBe("confident");
    expect(result.best?.confidence).toBe(92);
  });

  it("normalizes lowercase keys in wordConfidences", () => {
    const result = detectSize("SIZE M", { wordConfidences: { m: 88 } });
    expect(result.best?.confidence).toBe(88);
  });

  it("marks low-confidence reads as uncertain", () => {
    const lowWord = detectSize("SIZE M", { wordConfidences: { M: 45 } });
    expect(lowWord.status).toBe("uncertain");
    expect(lowWord.best).toMatchObject({
      size: "M",
      confidence: 45,
      needsConfirmation: true,
    });

    const lowPage = detectSize("SIZE M", { pageConfidence: 55 });
    expect(lowPage.status).toBe("uncertain");
    expect(lowPage.best?.confidence).toBe(55);
    expect(55).toBeLessThan(CONFIDENCE_THRESHOLD);
  });

  it("averages confidences across waist/length tokens", () => {
    const ok = detectSize("W32 L34", { wordConfidences: { W32: 88, L34: 60 } });
    expect(ok.status).toBe("confident");
    expect(ok.best).toMatchObject({ size: "W32 L34", confidence: 74 });

    const low = detectSize("W32 L34", { wordConfidences: { W32: 40, L34: 50 } });
    expect(low.status).toBe("uncertain");
    expect(low.best).toMatchObject({ confidence: 45, needsConfirmation: true });
  });

  it("falls back to 100 confidence when no OCR confidence is supplied", () => {
    const result = detectSize("SIZE M");
    expect(result.best?.confidence).toBe(100);
  });
});
