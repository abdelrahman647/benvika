import { expect, it } from "vitest";
import { generateSku } from "./sku";

it("uses the first three letters and six unambiguous random characters", () => {
  expect(generateSku("na-fisa")).toMatch(/^NAF-[A-HJ-NP-Z2-9]{6}$/);
});

it("rejects slugs with fewer than three letters", () => {
  expect(() => generateSku("ab-1")).toThrow(RangeError);
});

it("generates unique SKUs across repeated calls", () => {
  const seen = new Set(Array.from({ length: 50 }, () => generateSku("wekala")));
  expect(seen.size).toBe(50);
});
