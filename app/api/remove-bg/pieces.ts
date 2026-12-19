import sharp from "sharp";

import { findRegions } from "../../../lib/regions";

// Estimate separate pieces from the alpha mask. Touching garments count as one.
export async function separatePieces(png: ArrayBuffer) {
  const { data, info: { width, height } } = await sharp(png, { limitInputPixels: 50000000 })
    .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { ids, regions } = findRegions(data, width, height);
  if (!regions.length || regions.length > 8) return [];
  const pieces: Buffer[] = [];
  for (const region of regions) {
    const w = region.right - region.left + 1, h = region.bottom - region.top + 1;
    const cut = Buffer.alloc(w*h*4);
    for (let y=0; y<h; y++) {
      for (let x=0; x<w; x++) {
        const source = (region.top+y)*width + region.left+x;
        if (ids[source] === region.id) cut.writeUInt32LE(data.readUInt32LE(source*4), (y*w+x)*4);
      }
    }
    const padding = Math.ceil(Math.max(w,h)*0.05);
    pieces.push(await sharp(cut, { raw: { width: w, height: h, channels: 4 } })
      .flatten({ background: "white" })
      .extend({ top: padding, bottom: padding, left: padding, right: padding, background: "white" })
      .jpeg({ quality: 90 }).toBuffer());
  }
  return pieces;
}
