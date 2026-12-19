import { expect, it, describe } from "vitest";
import {
  formatPrice,
  isSold,
  canPrint,
  buildLabelLines,
  validateSkuSearch,
  barcodeOptions,
  detectPriceChange,
  shouldBlockPrint,
} from "./labelUtils";
import type { ItemWithSeller } from "./types";

const baseItem: ItemWithSeller = {
  id: "id-1",
  sku: "NAF-A1B2C3",
  seller_id: "s1",
  name: "Vintage Tee",
  color: "Blue",
  size: "M",
  price: 150,
  image_url: null,
  status: "available",
  created_at: "2026-01-01T00:00:00Z",
  seller_name: "Cairo Vintage",
};

describe("labelUtils", () => {
  describe("formatPrice", () => {
    it("formats to two decimal places", () => {
      expect(formatPrice(150)).toBe("150.00");
      expect(formatPrice(49.9)).toBe("49.90");
    });
  });

  describe("isSold", () => {
    it("returns true for sold items", () => {
      expect(isSold({ ...baseItem, status: "sold" })).toBe(true);
    });
    it("returns false for available items", () => {
      expect(isSold(baseItem)).toBe(false);
    });
  });

  describe("canPrint", () => {
    it("returns true for valid available items", () => {
      expect(canPrint(baseItem)).toBe(true);
    });
    it("returns false for sold items", () => {
      expect(canPrint({ ...baseItem, status: "sold" })).toBe(false);
    });
    it("returns false for items with invalid price", () => {
      expect(canPrint({ ...baseItem, price: 0 })).toBe(false);
      expect(canPrint({ ...baseItem, price: NaN })).toBe(false);
    });
  });

  describe("buildLabelLines", () => {
    it("returns all expected label lines", () => {
      const lines = buildLabelLines(baseItem);
      expect(lines).toEqual([
        "Cairo Vintage",
        "Vintage Tee",
        "Size: M | Color: Blue",
        "150.00 EGP",
        "NAF-A1B2C3",
      ]);
    });
    it("omits SKU line when SKU is empty", () => {
      const lines = buildLabelLines({ ...baseItem, sku: "" });
      expect(lines).toHaveLength(4);
    });
  });

  describe("validateSkuSearch", () => {
    it("returns null for empty query", () => {
      expect(validateSkuSearch("")).toBeNull();
      expect(validateSkuSearch("   ")).toBeNull();
    });
    it("returns trimmed query for valid input", () => {
      expect(validateSkuSearch("  NAF  ")).toBe("NAF");
    });
    it("returns error for too-long SKU", () => {
      expect(validateSkuSearch("a".repeat(65))).toBe("SKU is too long");
    });
  });

  describe("barcodeOptions", () => {
    it("returns CODE128 format options", () => {
      const opts = barcodeOptions("NAF-A1B2C3");
      expect(opts.format).toBe("CODE128");
      expect(opts.height).toBe(40);
      expect(opts.width).toBe(2);
      expect(opts.displayValue).toBe(true);
      expect(opts.font).toBe("monospace");
    });
  });

  // --- Regression tests for stale-label bug fixes ---

  describe("detectPriceChange (regression)", () => {
    it("returns false when price is the same", () => {
      const fresh = { ...baseItem, price: 150 };
      expect(detectPriceChange(baseItem, fresh)).toBe(false);
    });
    it("returns true when price increased", () => {
      const fresh = { ...baseItem, price: 200 };
      expect(detectPriceChange(baseItem, fresh)).toBe(true);
    });
    it("returns true when price decreased", () => {
      const fresh = { ...baseItem, price: 99.99 };
      expect(detectPriceChange(baseItem, fresh)).toBe(true);
    });
  });

  describe("shouldBlockPrint (regression)", () => {
    it("returns null for a valid available item", () => {
      expect(shouldBlockPrint(baseItem)).toBeNull();
    });
    it("returns a block reason for sold items", () => {
      const result = shouldBlockPrint({ ...baseItem, status: "sold" });
      expect(result).not.toBeNull();
      expect(result).toContain("no longer available");
    });
    it("returns a block reason for invalid price (zero)", () => {
      const result = shouldBlockPrint({ ...baseItem, price: 0 });
      expect(result).not.toBeNull();
      expect(result).toContain("Invalid price");
    });
    it("returns a block reason for NaN price", () => {
      const result = shouldBlockPrint({ ...baseItem, price: NaN });
      expect(result).not.toBeNull();
    });
    it("returns a block reason for negative price", () => {
      const result = shouldBlockPrint({ ...baseItem, price: -5 });
      expect(result).not.toBeNull();
    });
  });
});
