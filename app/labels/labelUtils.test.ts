import { expect, it, describe } from "vitest";
import { formatPrice, isSold, canPrint, buildLabelLines, validateSkuSearch, barcodeOptions } from "./labelUtils";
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
});
