import type { ItemWithSeller } from "./types";

export function formatPrice(price: number): string {
  return price.toFixed(2);
}

export function isSold(item: ItemWithSeller): boolean {
  return item.status === "sold";
}

export function canPrint(item: ItemWithSeller): boolean {
  return item.status === "available" && Number.isFinite(item.price) && item.price > 0;
}

export function buildLabelLines(item: ItemWithSeller): string[] {
  const lines = [
    item.seller_name,
    item.name,
    `Size: ${item.size} | Color: ${item.color}`,
    `${item.price.toFixed(2)} EGP`,
  ];
  if (item.sku) {
    lines.push(item.sku);
  }
  return lines;
}

export function validateSkuSearch(query: string): string | null {
  const trimmed = query.trim();
  if (!trimmed) return null;
  if (trimmed.length > 64) return "SKU is too long";
  return trimmed;
}

export function barcodeOptions(sku: string): {
  format: string;
  width: number;
  height: number;
  margin: number;
  displayValue: boolean;
  font: string;
  fontSize: number;
} {
  return {
    format: "CODE128",
    width: 2,
    height: 40,
    margin: 4,
    displayValue: true,
    font: "monospace",
    fontSize: 14,
  };
}
