export interface SizeChartEntry {
  size: string;
  chestWidthCm: number;
  lengthCm: number;
}

export const sizeChart: SizeChartEntry[] = [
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