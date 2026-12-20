import { colorHistogram } from "@/lib/garmentColor";
import { findRegions } from "@/lib/regions";

function canvas(width: number, height: number) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const ctx = element.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This device cannot prepare the photo.");
  return ctx;
}

async function predict(pixels: Uint8ClampedArray, signal: AbortSignal) {
  const worker = new Worker("/cutout/worker.js", { type: "module" });
  try {
    return await new Promise<Float32Array>((resolve, reject) => {
      const fail = () => reject(new Error("Could not load the free cutout tool. Check your connection and try again."));
      if (signal.aborted) return fail();
      signal.addEventListener("abort", fail, { once: true });
      worker.onerror = fail;
      worker.onmessage = ({ data }) => data?.length === 320 * 320 ? resolve(data) : fail();
      worker.postMessage(pixels);
    });
  } finally {
    worker.terminate();
  }
}

export async function localCutout(photo: File, signal: AbortSignal) {
  const image = await createImageBitmap(photo);
  const { width, height } = image;
  const input = canvas(320, 320);
  const full = canvas(width, height);
  input.drawImage(image, 0, 0, 320, 320);
  full.drawImage(image, 0, 0);
  image.close();
  const mask = await predict(input.getImageData(0, 0, 320, 320).data, signal);
  const alpha = input.createImageData(320, 320);
  for (let i = 0; i < mask.length; i++) {
    // Smooth the uncertain boundary, preserving the original full-resolution pixels.
    const t = Math.max(0, Math.min(1, (mask[i] - 0.25) / 0.5));
    alpha.data[4*i+3] = 255 * t*t * (3 - 2*t);
  }
  input.putImageData(alpha, 0, 0);
  full.globalCompositeOperation = "destination-in";
  full.imageSmoothingQuality = "high";
  full.drawImage(input.canvas, 0, 0, width, height);
  const pixels = full.getImageData(0, 0, width, height);
  const { regions, ids } = findRegions(pixels.data, width, height);
  if (!regions.length || regions.length > 8) {
    throw new Error("Could not isolate the items. Try one to eight separated pieces on a contrasting background.");
  }
  const pieces: {file: File; color: string}[] = [];
  for (const region of regions) {
    if (signal.aborted) throw new Error("Processing cancelled.");
    const w = region.right - region.left + 1, h = region.bottom - region.top + 1;
    const pad = Math.ceil(Math.max(w, h) * 0.05);
    const out = canvas(w + 2*pad, h + 2*pad);
    out.fillStyle = "#fff";
    out.fillRect(0, 0, out.canvas.width, out.canvas.height);
    const histogram = colorHistogram();
    const stride = Math.max(1, Math.floor(Math.sqrt(w*h / 12000)));
    const crop = out.getImageData(pad, pad, w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const src = (region.top+y)*width + region.left+x;
        if (ids[src] !== region.id) continue;
        if (!(x % stride) && !(y % stride)) histogram.sample(pixels.data, src*4);
        const opacity = pixels.data[src*4+3] / 255;
        for (let c = 0; c < 3; c++) {
          crop.data[(y*w+x)*4+c] = 255 + (pixels.data[src*4+c] - 255) * opacity;
        }
      }
    }
    out.putImageData(crop, pad, pad);
    const blob = await new Promise<Blob | null>(resolve => out.canvas.toBlob(resolve, "image/jpeg", 0.94));
    if (!blob) throw new Error("Unable to save this cutout. Try a smaller photo.");
    pieces.push({ file: new File([blob], "piece.jpg", { type: "image/jpeg" }), color: histogram.result() });
    out.canvas.width = 0;
  }
  return pieces;
}
