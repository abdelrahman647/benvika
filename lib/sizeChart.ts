export interface SizeChartEntry {
  size: string;
  chestWidthCm: number;
  lengthCm: number;
}

export const sizeChart: SizeChartEntry[] = [
  // Estimated from the existing 4 cm width and 2 cm length grading.
  { size: 'XXS', chestWidthCm: 40, lengthCm: 64 },
  { size: 'XS', chestWidthCm: 44, lengthCm: 66 },
  { size: 'S', chestWidthCm: 48, lengthCm: 68 },
  { size: 'M', chestWidthCm: 52, lengthCm: 70 },
  { size: 'L', chestWidthCm: 56, lengthCm: 72 },
  { size: 'XL', chestWidthCm: 60, lengthCm: 74 },
  { size: 'XXL', chestWidthCm: 64, lengthCm: 76 },
];

export function getSizeChart(): SizeChartEntry[] {
  return sizeChart;
}

export function findSize(size: string): SizeChartEntry | undefined {
  return sizeChart.find(entry => entry.size.toLowerCase() === size.toLowerCase());
}
export const sizes = sizeChart.map(entry => entry.size);

export function normalizeTag(tag: string) {
  const key = tag.trim().toUpperCase().replace(/[ -]/g, "");
  return findSize(key === "2XS" ? "XXS" : key === "2XL" ? "XXL" : key)?.size ?? "";
}

// Compare two flat measurements. Half a chart step is the most we interpolate.
export function closestSizes(width: number, length: number) {
  return sizeChart.filter(row => Math.abs(row.chestWidthCm - width) <= 2
    && Math.abs(row.lengthCm - length) <= 1);
}
