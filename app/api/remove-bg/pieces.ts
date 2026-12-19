import sharp from "sharp";

type Region = { id: number; left: number; top: number; right: number; bottom: number; area: number };

// Estimate separate pieces from the alpha mask. Touching garments count as one.
export async function separatePieces(png: ArrayBuffer) {
  const { data, info: { width, height } } = await sharp(png, { limitInputPixels: 50000000 })
    .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
    .toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const pixels = width * height;
  const ids = new Int32Array(pixels);
  const queue = new Int32Array(pixels);
  const regions: Region[] = [];
  for (let i = 0; i < pixels; i++) {
    if (ids[i] || data[4*i+3] < 48) continue;
    const id = i+1;
    let left = width, top = height, right = 0, bottom = 0, area = 1;
    queue[0] = i;
    ids[i] = id;
    for (let q = 0; q < area; q++) {
      const index = queue[q], x = index % width, y = Math.floor(index / width);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
      for (let row = Math.max(0, y-1); row <= Math.min(height-1, y+1); row++) {
        for (let col = Math.max(0, x-1); col <= Math.min(width-1, x+1); col++) {
          const next = row * width + col;
          if (ids[next] || data[next*4+3] < 48) continue;
          ids[next] = id;
          queue[area++] = next;
        }
      }
    }
    if (area >= pixels * 0.005) regions.push({ id, left, top, right, bottom, area });
  }
  if (!regions.length || regions.length > 8) return [];
  const pieces: Buffer[] = [];
  for (const region of regions.sort((a,b) => a.left - b.left || a.top - b.top)) {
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
