import { expect, it } from "vitest";
import sharp from "sharp";
import { separatePieces } from "./pieces";

async function mask(gap: number, count: number) {
  const shapes = Array.from({ length: count }, (_, i) =>
    `<rect x="${1 + i * (18 + gap)}" y="10" width="18" height="60" fill="${i ? "blue" : "red"}"/>`).join("");
  const png = await sharp(Buffer.from(`<svg width="200" height="80" xmlns="http://www.w3.org/2000/svg">${shapes}<rect width="2" height="2"/></svg>`)).png().toBuffer();
  return separatePieces(Uint8Array.from(png).buffer);
}

it("separates two pieces into individual JPEGs and excludes specks", async () => {
  const pieces = await mask(4, 2);
  expect(pieces).toHaveLength(2);
  for (let index = 0; index < pieces.length; index++) {
    const piece = pieces[index];
    expect((await sharp(piece).metadata()).format).toBe("jpeg");
    const rgb = await sharp(piece).resize(1,1).raw().toBuffer();
    expect(rgb[index ? 2 : 0]).toBeGreaterThan(200);
    expect(rgb[index ? 0 : 2]).toBeLessThan(100);
  }
});
it("counts touching pieces as a single silhouette", async () => {
  expect(await mask(0, 2)).toHaveLength(1);
});
it("does not invent pieces on noisy or crowded photos", async () => {
  expect(await mask(2, 0)).toHaveLength(0);
  expect(await mask(2, 9)).toHaveLength(0);
});
