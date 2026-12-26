import { measureVisibleTop } from "./collection";
import { photoHints, type GarmentHints } from "./garmentHints";
import { refineMask } from "@/lib/refineMask";
import { colorHistogram } from "@/lib/garmentColor";
import { findRegions } from "@/lib/regions";
import { cleanCutout, clearStandTip } from "@/lib/cutoutCleanup";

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

// Ignore tiny leftover changes and refuse aggressive cleanup that removes a
// noticeable part of a piece; staff can always retry the gentle cut in one tap.
const MIN_CLEANUP_PIXELS = 16;
const MAX_AUTO_CLEANUP_SHARE = 0.15;

export interface CutoutPiece {
  file: File;
  color: string;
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
    alpha.data[4*i+3] = mask[i]*255;
  }
  input.putImageData(alpha, 0, 0);
  const pixels = full.getImageData(0, 0, width, height);
  full.globalCompositeOperation = "copy";
  full.drawImage(input.canvas, 0, 0, width, height);
  refineMask(pixels.data, full.getImageData(0,0,width,height).data, width, height);
  full.canvas.width = 0;
  const cleaned = cleanCutout(pixels.data, width, height);
  const { regions, ids } = findRegions(pixels.data, width, height);
  if (!regions.length || regions.length > 8) {
    throw new Error("Could not isolate the items. Try one to eight separated pieces on a contrasting background.");
  }
  const pieces: CutoutPiece[] = [];
  for (const region of regions) {
    if (signal.aborted) throw new Error("Processing cancelled.");
    const w = region.right - region.left + 1, h = region.bottom - region.top + 1;
    const baseMatte = new Uint8ClampedArray(w*h);
    const cleanMatte = new Uint8ClampedArray(w*h);
    let baseArea = 0;


    const stride = Math.max(1, Math.floor(Math.sqrt(w*h / 12000)));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const src = (region.top+y)*width + region.left+x;
        if (ids[src] !== region.id) continue;

        const baseAlpha = pixels.data[src*4+3];
        const cleanAlpha = cleaned.alpha[src];
        baseMatte[y*w+x] = baseAlpha;
        cleanMatte[y*w+x] = cleanAlpha;
        if (baseAlpha >= 48) baseArea++;
      }
    }

    const renderPiece = async (matte: Uint8ClampedArray) => {
      const out = canvas(w, h);
      const crop = out.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const src = (region.top+y)*width + region.left+x;
          if (ids[src] !== region.id) continue;
          const dest = (y*w+x)*4;
          for (let c = 0; c < 3; c++) crop.data[dest+c] = pixels.data[src*4+c];
          crop.data[dest+3] = matte[y*w+x];
        }
      }
      out.putImageData(crop, 0, 0);
      const histogram = colorHistogram();
      for (let y=0; y<h; y+=stride) for (let x=0; x<w; x+=stride)
        histogram.sample(crop.data, (y*w+x)*4);
      const clipped = region.left <= 1 || region.top <= 1 ||
        region.right >= width-2 || region.bottom >= height-2;
      const box = photoHints(matte, w, h, clipped, histogram.colors());
      const file = await flatten(out.canvas, box.left, box.top, box.width, box.height);
      hints.set(file, box.hints);
      if (!box.hints.warning && !["Set","Shorts","Trousers"].includes(box.hints.category)) {
        const dimensions = measureVisibleTop(matte,w,width,box);
        if (dimensions) measurements.set(file,dimensions);
      }
      out.canvas.width = 0;
      const layer: Layer = { photo, left: region.left, top: region.top, w, h, matte };
      originals.set(file, layer);
      return {file, color: histogram.result()};
    };

    clearStandTip(cleanMatte, w, h);
    const cleanArea = cleanMatte.reduce((n, a) => n + Number(a >= 48), 0);
    const removed = baseArea - cleanArea;
    const removedShare = baseArea > 0 ? removed / baseArea : 0;
    const useStrong =
      removed >= MIN_CLEANUP_PIXELS &&
      cleanArea > 0 &&
      removedShare <= MAX_AUTO_CLEANUP_SHARE;


    if (useStrong) {
      const {file: strongFile, color} = await renderPiece(cleanMatte);
      const {file: gentleFile} = await renderPiece(baseMatte);
      const pair: CutoutPair = { strong: strongFile, gentle: gentleFile };
      variants.set(strongFile, pair);
      variants.set(gentleFile, pair);
      pieces.push({ file: strongFile, color });
    } else {
      pieces.push(await renderPiece(baseMatte));
    }
    if (signal.aborted) throw new Error("Processing cancelled.");
  }
  return pieces;
}

// Keep just the cropped alpha channel for corrections. Weak keys let discarded
// pieces release their source and matte when the intake screen moves on.
type Layer = { photo: File; left:number; top:number; w:number; h:number; matte:Uint8ClampedArray };
const measurements = new WeakMap<File, NonNullable<ReturnType<typeof measureVisibleTop>>>();
export function proportions(file:File) { return measurements.get(file); }
const hints = new WeakMap<File, GarmentHints>();
export function garmentHints(file:File) { return hints.get(file); }
const originals = new WeakMap<File, Layer>();
type CutoutPair = { strong: File; gentle: File };
const variants = new WeakMap<File, CutoutPair>();

export interface CutoutAlternative {
  file: File;
  /** True when the alternative is the gentler, uncleaned cut. */
  gentler: boolean;
}

/** The other cleanup variant for a piece, when automatic cleanup changed it. */
export function cutoutAlternative(file: File): CutoutAlternative | undefined {
  const pair = variants.get(file);
  if (!pair) return undefined;
  return file === pair.strong
    ? { file: pair.gentle, gentler: true }
    : { file: pair.strong, gentler: false };
}

async function flatten(source: HTMLCanvasElement, x:number, y:number, w:number, h:number) {
  const pad = Math.ceil(Math.max(w,h)*0.05);
  const out = canvas(w+2*pad,h+2*pad);
  out.fillStyle = "white";
  out.fillRect(0,0,out.canvas.width,out.canvas.height);
  out.drawImage(source,x,y,w,h,pad,pad,w,h);
  const blob = await new Promise<Blob|null>(resolve => out.canvas.toBlob(resolve,"image/jpeg",0.94));
  out.canvas.width = 0;
  if (!blob) throw new Error("Could not prepare the cutout.");
  return new File([blob],"piece.jpg",{type:blob.type});
}

export async function openLayer(file:File, target:HTMLCanvasElement) {
  const layer = originals.get(file);
  const source = layer?.photo ?? file;
  const image = await createImageBitmap(source);
  target.width=image.width;
  target.height=image.height;
  const ctx=target.getContext("2d")!;
  ctx.drawImage(image,0,0);
  if (layer) {
    const {left,top,w,h,matte}=layer;
    const crop=ctx.getImageData(left,top,w,h);
    for(let i=0;i<matte.length;i++) crop.data[4*i+3]=matte[i];
    ctx.clearRect(0,0,target.width,target.height);
    ctx.putImageData(crop,left,top);
  }
  return {source,image};
}

export async function saveLayer(photo:File, target:HTMLCanvasElement) {
  const {width,height}=target;
  const data=target.getContext("2d")!.getImageData(0,0,width,height).data;
  let left=width, top=height, right=-1, bottom=-1;
  for(let i=0;i<width*height;i++){
    if(data[4*i+3]<48) continue;
    const x=i%width, y=Math.floor(i/width);
    left=Math.min(x,left); right=Math.max(x,right);
    top=Math.min(y,top); bottom=Math.max(y,bottom);
  }
  if(right<left) throw new Error("The cutout is empty. Restore part of the item first.");
  const w=right-left+1,h=bottom-top+1;
  const matte=new Uint8ClampedArray(w*h);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) matte[y*w+x]=data[4*((top+y)*width+left+x)+3];
  const file=await flatten(target,left,top,w,h);
  originals.set(file,{photo,left,top,w,h,matte});
  return file;
}
