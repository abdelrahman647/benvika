import { describe, expect, it } from "vitest";
import {
  decideAutoSize,
  intakeSizeFromText,
  type IntakeSizeResult,
} from "./autoSize";

describe("intakeSizeFromText", () => {
  it("accepts confident chart sizes and normalizes aliases", () => {
    expect(intakeSizeFromText("SIZE: M")).toMatchObject({
      size: "M",
      status: "confident",
    });
    expect(intakeSizeFromText("size: 2xl")).toMatchObject({
      size: "XXL",
      status: "confident",
    });
    expect(intakeSizeFromText("WEKALA\nXS\n100% COTTON")).toMatchObject({
      size: "XS",
      status: "confident",
    });
  });

  it("keeps chart-valid candidates for manual confirmation when the read is ambiguous", () => {
    const result = intakeSizeFromText("SIZE: M / L");
    expect(result.size).toBeNull();
    expect(result.status).toBe("ambiguous");
    expect(result.candidates.map((candidate) => candidate.size)).toEqual(["M", "L"]);
  });

  it("rejects numeric, waist/length and XXXL reads from auto-apply and suggestions", () => {
    for (const text of ["SIZE: 42", "SIZE: XXXL", "W32 L34"]) {
      const result = intakeSizeFromText(text);
      expect(result.size).toBeNull();
      expect(result.candidates).toEqual([]);
      expect(result.status).toBe("none");
      expect(result.outOfChart).toBe(true);
    }
  });

  it("only suggests sizes present in the shared chart", () => {
    const result = intakeSizeFromText("SIZE: M", {}, ["L", "XL"]);
    expect(result.size).toBeNull();
    expect(result.candidates).toEqual([]);
    expect(result.outOfChart).toBe(true);
  });
});

describe("decideAutoSize", () => {
  const file = new File(["piece"], "piece.jpg", { type: "image/jpeg" });
  const otherFile = new File(["other"], "other.jpg", { type: "image/jpeg" });
  const confident: IntakeSizeResult = {
    size: "M",
    status: "confident",
    candidates: [{ size: "M", confidence: 96 }],
    outOfChart: false,
  };
  const uncertain: IntakeSizeResult = {
    size: null,
    status: "uncertain",
    candidates: [{ size: "M", confidence: 60 }],
    outOfChart: false,
  };

  it("auto-applies a confident read only when the size is empty and not manual", () => {
    expect(
      decideAutoSize({ file, request: 1 }, { file, request: 1 }, confident, {
        size: "",
        manual: false,
      }),
    ).toEqual({ commit: true, apply: true, size: "M" });
  });

  it("never overwrites a seller's manual choice", () => {
    expect(
      decideAutoSize({ file, request: 1 }, { file, request: 1 }, confident, {
        size: "L",
        manual: true,
      }),
    ).toEqual({ commit: true, apply: false, reason: "manual" });
    // Clearing the field manually still counts as a seller choice.
    expect(
      decideAutoSize({ file, request: 1 }, { file, request: 1 }, confident, {
        size: "",
        manual: true,
      }),
    ).toEqual({ commit: true, apply: false, reason: "manual" });
  });

  it("keeps an already-filled auto size without re-applying", () => {
    expect(
      decideAutoSize({ file, request: 1 }, { file, request: 1 }, confident, {
        size: "M",
        manual: false,
      }),
    ).toEqual({ commit: true, apply: false, reason: "filled" });
  });

  it("stores uncertain reads as suggestions without applying them", () => {
    expect(
      decideAutoSize({ file, request: 1 }, { file, request: 1 }, uncertain, {
        size: "",
        manual: false,
      }),
    ).toEqual({ commit: true, apply: false, reason: "uncertain" });
  });

  it("ignores stale results from a previous photo, request or unmounted scan", () => {
    expect(
      decideAutoSize({ file, request: 1 }, { file, request: 2 }, confident, {
        size: "",
        manual: false,
      }),
    ).toEqual({ commit: false, reason: "stale" });
    expect(
      decideAutoSize({ file, request: 1 }, { file: otherFile, request: 1 }, confident, {
        size: "",
        manual: false,
      }),
    ).toEqual({ commit: false, reason: "stale" });
    expect(
      decideAutoSize({ file, request: 1 }, null, confident, {
        size: "",
        manual: false,
      }),
    ).toEqual({ commit: false, reason: "stale" });
    expect(
      decideAutoSize({ file, request: 1 }, { file: otherFile, request: 1 }, confident, {
        size: "L",
        manual: true,
      }),
    ).toEqual({ commit: false, reason: "stale" });
  });
});
