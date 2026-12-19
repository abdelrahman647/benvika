type Region = { id: number; left: number; top: number; right: number; bottom: number; area: number };

// Connected foreground regions in an RGBA image. Ignore specks smaller than 0.5%.
export function findRegions(data: Uint8Array | Uint8ClampedArray, width: number, height: number) {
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
  regions.sort((a,b) => a.left - b.left || a.top - b.top);
  return { ids, regions };
}
