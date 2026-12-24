// Automatic cutout cleanup for real shop photos.
//
// The on-device cutout model often keeps things that are not part of the
// garment: hooks, plastic stands, hangers, a hand holding the piece and a soft
// shadow halo. This module trims those leftovers without touching the fabric
// print:
//
// 1. Backdrop flood: remove edge-connected pixels that match the photographed
//    backdrop, only when the garment colour is clearly different from it.
// 2. Thin-shape pruning: remove thin protrusions (hooks, stand poles, dotted
//    poles) while keeping pixels close to the surviving garment core, which
//    preserves collars, cuffs and corners attached to the core.
// 3. Exterior hand removal: a skin-coloured region is removed only when it is
//    thick enough to be a hand and reaches the outside edge of the cutout.
// 4. Halo clear: drop translucent leftover pixels around removed areas.
//
// Pure typed-array code (no DOM) so it can run in a worker or be unit tested.

export type RGB = [number, number, number];

export interface CutoutCleanupOptions {
  /** Max RGB distance from the sampled backdrop colour for the edge flood. */
  backdropTolerance?: number;
  /** Never let the edge flood remove more than this share of the cutout. */
  maxBackdropRemovedShare?: number;
  /** Only flood opaque pixels this close to transparent background (share of shorter side). */
  maxBackdropDepthFraction?: number;
  /** Minimum fabric/backdrop colour distance before colour cleanup runs. */
  minFabricBackdropDistance?: number;
  /** Skip cleanup when too much of the garment matches the backdrop colour. */
  maxCloseToBackdropShare?: number;
  /** Pruning radius as a fraction of the shorter image side. */
  pruneRadiusFraction?: number;
  /** Pixels within radius * keepFactor of the surviving core are preserved. */
  pruneKeepFactor?: number;
  /** Only prune when a core this big survives (thin straps stay untouched). */
  minCoreShare?: number;
  /** Smallest surviving core component, as a share of the whole core. */
  minCoreComponentShare?: number;
  /** Smallest surviving core component, in pixels. */
  minCoreComponentArea?: number;
  /** Hand thickness radius as a fraction of the shorter image side. */
  handRadiusFraction?: number;
  /** Remove skin pixels within radius * reachFactor of the hand core. */
  handReachFactor?: number;
  /** Skip hand removal when this much of the garment reads as skin tone. */
  maxSkinShare?: number;
  /** Divisor for the soft halo clearing radius (based on longest side). */
  haloRadiusDivisor?: number;
  /** Only clear translucent halo pixels this close to the backdrop colour (RGB distance). */
  haloColorTolerance?: number;
  /** Dotted stand removal: max thickness (as a fraction of the shorter side). */
  standThinFraction?: number;
  /** Dotted stand removal: background must reach this far on both sides (shorter-side fraction). */
  standGapFraction?: number;
  /** Dotted stand removal: fg/background transitions needed in a vertical window. */
  standTransitions?: number;
  /** Perforated stand strip: maximum strip width as a fraction of the shorter side. */
  standStripWidthFraction?: number;
  /** Perforated stand strip: minimum slot height as a fraction of the shorter side. */
  standSlotMinHeightFraction?: number;
  /** Perforated stand strip: maximum slot width as a fraction of the shorter side. */
  standSlotMaxWidthFraction?: number;
}

export interface CutoutCleanupStats {
  /** Foreground pixels (alpha >= 50%) before cleanup. */
  foreground: number;
  /** Sampled background colour from transparent border pixels. */
  backdrop: RGB | null;
  /** Sampled median garment colour. */
  fabric: RGB | null;
  fabricBackdropDistance: number;
  closeToBackdropShare: number;
  skinShare: number;
  backdropRemoved: number;
  prunedRemoved: number;
  skinRemoved: number;
  /** Dotted stand/hanger rods between garment parts. */
  standRemoved: number;
  haloCleared: number;
  /** Total pixels whose alpha ended up 0 because of cleanup. */
  removed: number;
  /** Stages that were deliberately skipped. */
  skipped: string[];
}

export interface CutoutCleanupResult {
  /** Cleaned alpha channel, one byte per pixel (0-255). */
  alpha: Uint8ClampedArray;
  stats: CutoutCleanupStats;
}

const DEFAULTS = {
  backdropTolerance: 42,
  maxBackdropRemovedShare: 0.08,
  maxBackdropDepthFraction: 0.03,
  minFabricBackdropDistance: 70,
  maxCloseToBackdropShare: 0.25,
  pruneRadiusFraction: 0.024,
  pruneKeepFactor: 1.5,
  minCoreShare: 0.3,
  minCoreComponentShare: 0.01,
  minCoreComponentArea: 200,
  handRadiusFraction: 0.02,
  handReachFactor: 2.2,
  maxSkinShare: 0.2,
  haloRadiusDivisor: 110,
  haloColorTolerance: 30,
  standThinFraction: 0.012,
  standGapFraction: 0.06,
  standTransitions: 3,
  standStripWidthFraction: 0.056,
  standSlotMinHeightFraction: 0.015,
  standSlotMaxWidthFraction: 0.02,
} as const;

/** YCbCr skin range used to spot a hand holding the item. */
export function looksLikeSkin(r: number, g: number, b: number): boolean {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return (
    y > 70 &&
    cr >= 133 &&
    cr <= 180 &&
    cb >= 80 &&
    cb <= 130 &&
    r > g &&
    g > b &&
    r - Math.min(g, b) > 12
  );
}

/** Darker, shaded skin only followed when it touches an unambiguous skin region. */
export function looksLikeShadowedSkin(r: number, g: number, b: number): boolean {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return (
    y > 35 &&
    y <= 75 &&
    cr >= 132 &&
    cr <= 182 &&
    cb >= 78 &&
    cb <= 132 &&
    r > g &&
    g > b &&
    r - g > 16 &&
    r - Math.min(g, b) > 18
  );
}

function median(values: number[]): number {
  if (!values.length) return 0;
  values.sort((a, b) => a - b);
  return values[values.length >> 1];
}

/** Chamfer distance from every pixel to the nearest seed pixel (seeds = 0). */
function distanceTo(seeds: Uint8Array, width: number, height: number): Float32Array {
  const count = width * height;
  const INF = 1e9;
  const NEAR = 1.41421356;
  const dist = new Float32Array(count);
  for (let i = 0; i < count; i++) dist[i] = seeds[i] ? 0 : INF;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      if (seeds[i]) continue;
      let value = dist[i];
      if (x > 0) value = Math.min(value, dist[i - 1] + 1);
      if (y > 0) {
        value = Math.min(value, dist[i - width] + 1);
        if (x > 0) value = Math.min(value, dist[i - width - 1] + NEAR);
        if (x < width - 1) value = Math.min(value, dist[i - width + 1] + NEAR);
      }
      dist[i] = value;
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width;
    for (let x = width - 1; x >= 0; x--) {
      const i = row + x;
      if (seeds[i]) continue;
      let value = dist[i];
      if (x < width - 1) value = Math.min(value, dist[i + 1] + 1);
      if (y < height - 1) {
        value = Math.min(value, dist[i + width] + 1);
        if (x < width - 1) value = Math.min(value, dist[i + width + 1] + NEAR);
        if (x > 0) value = Math.min(value, dist[i + width - 1] + NEAR);
      }
      dist[i] = value;
    }
  }
  return dist;
}

/** 8-connected components of a binary mask, labelled from 1. */
function labelComponents(mask: Uint8Array, width: number, height: number) {
  const count = width * height;
  const labels = new Int32Array(count);
  const queue = new Int32Array(count);
  const sizes: number[] = [0];
  for (let start = 0; start < count; start++) {
    if (!mask[start] || labels[start]) continue;
    const id = sizes.length;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    labels[start] = id;
    while (head < tail) {
      const i = queue[head++];
      const x = i % width;
      const y = (i - x) / width;
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(width - 1, x + 1);
      const y0 = Math.max(0, y - 1);
      const y1 = Math.min(height - 1, y + 1);
      for (let ny = y0; ny <= y1; ny++) {
        const row = ny * width;
        for (let nx = x0; nx <= x1; nx++) {
          const j = row + nx;
          if (mask[j] && !labels[j]) {
            labels[j] = id;
            queue[tail++] = j;
          }
        }
      }
    }
    sizes.push(tail);
  }
  return { labels, sizes, count: sizes.length - 1 };
}

/**
 * Automatically clean an alpha prediction using the original photo colours.
 * The input pixel buffer is not modified; the returned alpha channel is.
 */
export function cleanCutout(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: CutoutCleanupOptions = {},
): CutoutCleanupResult {
  const opts = { ...DEFAULTS, ...options };
  const count = width * height;
  const minSide = Math.min(width, height);
  const maxSide = Math.max(width, height);

  const base = new Uint8ClampedArray(count);
  let foreground = 0;
  for (let i = 0; i < count; i++) {
    const a = rgba[4 * i + 3];
    base[i] = a;
    if (a >= 128) foreground++;
  }
  const out = new Uint8ClampedArray(base);
  const removed = new Uint8Array(count);
  const skipped: string[] = [];
  const stats: CutoutCleanupStats = {
    foreground,
    backdrop: null,
    fabric: null,
    fabricBackdropDistance: 0,
    closeToBackdropShare: 0,
    skinShare: 0,
    backdropRemoved: 0,
    prunedRemoved: 0,
    skinRemoved: 0,
    standRemoved: 0,
    haloCleared: 0,
    removed: 0,
    skipped,
  };

  if (!count || foreground === 0) {
    stats.skipped.push("empty-cutout");
    return { alpha: out, stats };
  }

  // ---- Reference colours -------------------------------------------------
  const band = Math.max(2, Math.round(minSide * 0.02));
  const br: number[] = [];
  const bg: number[] = [];
  const bb: number[] = [];
  for (let y = 0; y < height; y++) {
    const nearVerticalEdge = y < band || y >= height - band;
    for (let x = 0; x < width; x++) {
      if (!nearVerticalEdge && x >= band && x < width - band) continue;
      const i = y * width + x;
      if (base[i] >= 8) continue;
      const p = 4 * i;
      br.push(rgba[p]);
      bg.push(rgba[p + 1]);
      bb.push(rgba[p + 2]);
    }
  }

  let backdrop: RGB | null = null;
  let fabric: RGB | null = null;
  let allowColourSteps = false;
  let skinShare = 0;
  if (br.length >= 20) {
    backdrop = [median(br), median(bg), median(bb)];
    stats.backdrop = backdrop;
    const fr: number[] = [];
    const fg: number[] = [];
    const fb: number[] = [];
    const step = Math.max(1, Math.floor(Math.sqrt(count / 8000)));
    let opaque = 0;
    let close = 0;
    let skinSamples = 0;
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const i = y * width + x;
        if (base[i] < 230) continue;
        const p = 4 * i;
        const r = rgba[p];
        const g = rgba[p + 1];
        const b = rgba[p + 2];
        fr.push(r);
        fg.push(g);
        fb.push(b);
        opaque++;
        const dr = r - backdrop[0];
        const dg = g - backdrop[1];
        const db = b - backdrop[2];
        if (dr * dr + dg * dg + db * db <= opts.backdropTolerance ** 2) close++;
        if (looksLikeSkin(r, g, b)) skinSamples++;
      }
    }
    if (opaque > 0) {
      fabric = [median(fr), median(fg), median(fb)];
      stats.fabric = fabric;
      stats.fabricBackdropDistance = Math.sqrt(
        (fabric[0] - backdrop[0]) ** 2 +
          (fabric[1] - backdrop[1]) ** 2 +
          (fabric[2] - backdrop[2]) ** 2,
      );
      stats.closeToBackdropShare = close / opaque;
      skinShare = skinSamples / opaque;
      stats.skinShare = skinShare;
      const similar =
        stats.fabricBackdropDistance < opts.minFabricBackdropDistance ||
        stats.closeToBackdropShare > opts.maxCloseToBackdropShare;
      if (similar) {
        // White garment on a white wall, cream on cream, etc. Any extra pass
        // would risk eating the fabric, so leave the model cutout untouched.
        stats.skipped.push("similar-fabric-and-backdrop");
        return { alpha: out, stats };
      }
      allowColourSteps = true;
    }
  } else {
    stats.skipped.push("backdrop");
  }

  // ---- 1. Edge-connected backdrop flood ---------------------------------
  if (allowColourSteps && backdrop) {
    const toleranceSq = opts.backdropTolerance ** 2;
    const bgColour = backdrop;
    const distanceSq = (i: number) => {
      const p = 4 * i;
      const dr = rgba[p] - bgColour[0];
      const dg = rgba[p + 1] - bgColour[1];
      const db = rgba[p + 2] - bgColour[2];
      return dr * dr + dg * dg + db * db;
    };
    // Only eat backdrop-coloured pixels in a thin rim around the silhouette.
    // A white print touching the sleeve edge can match the wall colour but
    // continues inward; keeping the flood shallow preserves it.
    const transparentSeeds = new Uint8Array(count);
    for (let i = 0; i < count; i++) transparentSeeds[i] = base[i] < 128 ? 1 : 0;
    const toTransparent = distanceTo(transparentSeeds, width, height);
    const depthLimit = Math.max(4, Math.round(minSide * opts.maxBackdropDepthFraction));
    const isBackdropPixel = (i: number) =>
      distanceSq(i) <= toleranceSq && toTransparent[i] <= depthLimit;

    const seen = new Uint8Array(count);
    const stack = new Int32Array(count);
    let sp = 0;
    const push = (i: number) => {
      if (seen[i]) return;
      if (out[i] < 128 || isBackdropPixel(i)) {
        seen[i] = 1;
        stack[sp++] = i;
      }
    };
    for (let x = 0; x < width; x++) {
      push(x);
      push((height - 1) * width + x);
    }
    for (let y = 0; y < height; y++) {
      push(y * width);
      push(y * width + width - 1);
    }
    while (sp > 0) {
      const i = stack[--sp];
      const x = i % width;
      const y = (i - x) / width;
      if (x > 0) push(i - 1);
      if (x < width - 1) push(i + 1);
      if (y > 0) push(i - width);
      if (y < height - 1) push(i + width);
    }
    let candidates = 0;
    for (let i = 0; i < count; i++) {
      if (seen[i] && out[i] >= 128 && isBackdropPixel(i)) candidates++;
    }
    if (candidates > 0 && candidates <= foreground * opts.maxBackdropRemovedShare) {
      for (let i = 0; i < count; i++) {
        if (seen[i] && out[i] >= 128 && isBackdropPixel(i)) {
          out[i] = 0;
          removed[i] = 1;
          stats.backdropRemoved++;
        }
      }
    } else if (candidates > 0) {
      stats.skipped.push("backdrop-too-large");
    }
  }

  // ---- 2. Thin-shape pruning (hooks, stand poles) ------------------------
  let fgMask = new Uint8Array(count);
  let fgCount = 0;
  for (let i = 0; i < count; i++) {
    if (out[i] >= 128) {
      fgMask[i] = 1;
      fgCount++;
    }
  }
  if (fgCount > 0) {
    const radius = Math.max(3, Math.round(minSide * opts.pruneRadiusFraction));
    const backgroundSeeds = new Uint8Array(count);
    for (let i = 0; i < count; i++) backgroundSeeds[i] = fgMask[i] ? 0 : 1;
    const toBackground = distanceTo(backgroundSeeds, width, height);
    const core = new Uint8Array(count);
    let coreTotal = 0;
    for (let i = 0; i < count; i++) {
      if (fgMask[i] && toBackground[i] > radius) {
        core[i] = 1;
        coreTotal++;
      }
    }
    if (coreTotal >= fgCount * opts.minCoreShare && coreTotal > 0) {
      const { labels, sizes } = labelComponents(core, width, height);
      const minArea = Math.max(
        opts.minCoreComponentArea,
        coreTotal * opts.minCoreComponentShare,
      );
      const kept = new Uint8Array(count);
      const dropped = new Uint8Array(count);
      let droppedTotal = 0;
      for (let i = 0; i < count; i++) {
        if (!core[i]) continue;
        if (sizes[labels[i]] >= minArea) kept[i] = 1;
        else {
          dropped[i] = 1;
          droppedTotal++;
        }
      }
      const toKept = distanceTo(kept, width, height);
      const toDropped = droppedTotal > 0 ? distanceTo(dropped, width, height) : null;
      const keepRadius = radius * opts.pruneKeepFactor;
      for (let i = 0; i < count; i++) {
        if (!fgMask[i] || removed[i]) continue;
        if (toKept[i] > keepRadius || (toDropped && toDropped[i] <= toKept[i])) {
          out[i] = 0;
          removed[i] = 1;
          stats.prunedRemoved++;
        }
      }
    } else {
      stats.skipped.push("prune");
    }
  }

  // ---- 3. Exterior hand removal ------------------------------------------
  if (
    allowColourSteps &&
    fabric &&
    !looksLikeSkin(fabric[0], fabric[1], fabric[2]) &&
    skinShare <= opts.maxSkinShare
  ) {
    const skin = new Uint8Array(count);
    const shadowed = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      if (out[i] < 128 || removed[i]) continue;
      const p = 4 * i;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      if (looksLikeSkin(r, g, b)) skin[i] = 1;
      else if (looksLikeShadowedSkin(r, g, b)) shadowed[i] = 1;
    }
    let skinTotal = 0;
    for (let i = 0; i < count; i++) if (skin[i]) skinTotal++;
    if (skinTotal > 0) {
      const notSkin = new Uint8Array(count);
      for (let i = 0; i < count; i++) notSkin[i] = skin[i] ? 0 : 1;
      const toNonSkin = distanceTo(notSkin, width, height);
      const handRadius = Math.max(4, Math.round(minSide * opts.handRadiusFraction));
      const core = new Uint8Array(count);
      for (let i = 0; i < count; i++) {
        if (skin[i] && toNonSkin[i] > handRadius) core[i] = 1;
      }
      let coreTotal = 0;
      for (let i = 0; i < count; i++) if (core[i]) coreTotal++;
      if (coreTotal > 0) {
        // Distance to the outside of the cutout so only a hand touching the
        // edge of the piece can be removed, never a skin-coloured print.
        const backgroundSeeds = new Uint8Array(count);
        for (let i = 0; i < count; i++) backgroundSeeds[i] = out[i] >= 128 ? 0 : 1;
        const toOutside = distanceTo(backgroundSeeds, width, height);

        const { labels, sizes, count: componentCount } = labelComponents(core, width, height);
        // Group core pixels per component once; hand cores are small.
        const members: (Int32Array | undefined)[] = new Array(componentCount + 1);
        const memberCounts = new Int32Array(componentCount + 1);
        for (let i = 0; i < count; i++) {
          if (!core[i]) continue;
          const id = labels[i];
          if (memberCounts[id] === 0) members[id] = new Int32Array(sizes[id]);
          members[id]![memberCounts[id]++] = i;
        }

        const reach = handRadius * opts.handReachFactor;
        const minArea = Math.max(150, minSide * 0.4);
        const seeds = new Uint8Array(count);
        const touched: number[] = [];
        const removedSkin = new Uint8Array(count);
        let anyRemovedSkin = false;
        for (let id = 1; id <= componentCount; id++) {
          if (sizes[id] < minArea) continue;
          const memberList = members[id]!;
          for (let m = 0; m < memberList.length; m++) {
            seeds[memberList[m]] = 1;
            touched.push(memberList[m]);
          }
          const toCore = distanceTo(seeds, width, height);
          let nearEdge = 0;
          for (let i = 0; i < count; i++) {
            if (skin[i] && toCore[i] <= reach && toOutside[i] <= 2) {
              nearEdge++;
              if (nearEdge >= 3) break;
            }
          }
          if (nearEdge >= 3) {
            for (let i = 0; i < count; i++) {
              if (!skin[i] || removed[i] || toCore[i] > reach) continue;
              out[i] = 0;
              removed[i] = 1;
              removedSkin[i] = 1;
              anyRemovedSkin = true;
              stats.skinRemoved++;
            }
          }
          for (const i of touched) seeds[i] = 0;
          touched.length = 0;
        }
        // Once a hand is clearly removed, trim its darker shaded edge too.
        // Only pixels near the hand that was actually removed qualify, so warm
        // shadows elsewhere on the garment are left untouched.
        if (anyRemovedSkin) {
          const toRemovedSkin = distanceTo(removedSkin, width, height);
          const shadowReach = handRadius * 5;
          for (let i = 0; i < count; i++) {
            if (!shadowed[i] || removed[i] || out[i] < 128 || toRemovedSkin[i] > shadowReach) continue;
            out[i] = 0;
            removed[i] = 1;
            stats.skinRemoved++;
          }
        }
      }
    }
  } else {
    stats.skipped.push("skin");
  }

  // ---- 3b. Dotted stand-rod removal --------------------------------------
  // A hanger stand often leaves a thin dotted rod in the gap between two parts
  // of one garment (for example between trouser legs). The rod is (a) thin,
  // (b) inside a gap that opens to the background on both sides, and
  // (c) dotted: the column alternates foreground and background. Solid fabric
  // and printed patterns fail (c), so only the stand rod is removed.
  if (allowColourSteps) {
    const thinLimit = Math.max(3, Math.round(minSide * opts.standThinFraction));
    const gapLimit = Math.max(8, Math.round(minSide * opts.standGapFraction));
    const windowHalf = Math.max(12, Math.round(minSide * 0.05));
    const bgSeeds = new Uint8Array(count);
    for (let i = 0; i < count; i++) bgSeeds[i] = out[i] < 128 ? 1 : 0;
    const toBG = distanceTo(bgSeeds, width, height);
    const leftGap = new Int32Array(count);
    const rightGap = new Int32Array(count);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let gap = 0;
      for (let x = 0; x < width; x++) {
        leftGap[row + x] = gap;
        gap = out[row + x] < 128 ? 0 : gap + 1;
      }
      gap = 0;
      for (let x = width - 1; x >= 0; x--) {
        rightGap[row + x] = gap;
        gap = out[row + x] < 128 ? 0 : gap + 1;
      }
    }
    const transitions = new Uint16Array(count);
    const prefix = new Uint32Array(height + 1);
    for (let x = 0; x < width; x++) {
      prefix[0] = 0;
      for (let y = 1; y < height; y++) {
        prefix[y] =
          prefix[y - 1] + (out[y * width + x] >= 128 === out[(y - 1) * width + x] >= 128 ? 0 : 1);
      }
      for (let y = 0; y < height; y++) {
        const y0 = Math.max(0, y - windowHalf);
        const y1 = Math.min(height - 1, y + windowHalf);
        transitions[y * width + x] = prefix[y1 + 1] - prefix[y0];
      }
    }
    for (let i = 0; i < count; i++) {
      if (out[i] < 128 || removed[i]) continue;
      if (toBG[i] > thinLimit) continue;
      if (leftGap[i] > gapLimit || rightGap[i] > gapLimit) continue;
      if (transitions[i] < opts.standTransitions) continue;
      out[i] = 0;
      removed[i] = 1;
      stats.standRemoved++;
    }
  }

  // ---- 3c. Perforated hanger-stand strip removal --------------------------
  // A shop stand often has a wider plastic/metal strip with rectangular slots
  // down its centre. The cutout keeps that band between two parts of a garment
  // (for example between trouser legs) and can even bridge it to one leg. The
  // slots are tall narrow enclosed holes; two or more vertically aligned slots
  // identify the strip. Only foreground next to a background gap is trimmed.
  if (allowColourSteps) {
    const slotMinH = Math.max(6, Math.round(minSide * opts.standSlotMinHeightFraction));
    const slotMaxW = Math.max(2, Math.round(minSide * opts.standSlotMaxWidthFraction));
    const slotMinArea = Math.max(8, Math.round(minSide * 0.01));
    const stripMaxW = Math.max(8, Math.round(minSide * opts.standStripWidthFraction));
    const alignTol = Math.max(3, Math.round(minSide * 0.02));
    const groupGap = Math.max(12, Math.round(minSide * 0.12));
    const maxExtend = Math.max(32, Math.round(minSide * 0.4));
    const bgLabel = new Int32Array(count);
    const queue = new Int32Array(count);
    type Slot = { x0: number; y0: number; x1: number; y1: number; cx: number; cy: number };
    const slots: Slot[] = [];
    let bgId = 0;
    for (let start = 0; start < count; start++) {
      if (bgLabel[start] || out[start] >= 128) continue;
      bgId++;
      let head = 0;
      let tail = 0;
      let x0 = width;
      let y0 = height;
      let x1 = -1;
      let y1 = -1;
      let border = false;
      queue[tail++] = start;
      bgLabel[start] = bgId;
      while (head < tail) {
        const i = queue[head++];
        const x = i % width;
        const y = (i - x) / width;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) border = true;
        if (x > 0) {
          const j = i - 1;
          if (!bgLabel[j] && out[j] < 128) { bgLabel[j] = bgId; queue[tail++] = j; }
        }
        if (x < width - 1) {
          const j = i + 1;
          if (!bgLabel[j] && out[j] < 128) { bgLabel[j] = bgId; queue[tail++] = j; }
        }
        if (y > 0) {
          const j = i - width;
          if (!bgLabel[j] && out[j] < 128) { bgLabel[j] = bgId; queue[tail++] = j; }
        }
        if (y < height - 1) {
          const j = i + width;
          if (!bgLabel[j] && out[j] < 128) { bgLabel[j] = bgId; queue[tail++] = j; }
        }
      }
      if (border) continue;
      const w = x1 - x0 + 1;
      const h = y1 - y0 + 1;
      if (w <= slotMaxW && h >= slotMinH && h >= w * 1.8 && tail >= slotMinArea) {
        slots.push({ x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 });
      }
    }

    if (slots.length >= 2) {
      const used = new Uint8Array(slots.length);
      for (let s = 0; s < slots.length; s++) {
        if (used[s]) continue;
        used[s] = 1;
        const group = [s];
        for (let k = 0; k < group.length; k++) {
          const a = slots[group[k]];
          for (let t = 0; t < slots.length; t++) {
            if (used[t]) continue;
            const b = slots[t];
            if (Math.abs(b.cx - a.cx) > alignTol) continue;
            const gap = b.y0 >= a.y1 ? b.y0 - a.y1 : a.y0 >= b.y1 ? a.y0 - b.y1 : 0;
            if (gap > groupGap) continue;
            used[t] = 1;
            group.push(t);
          }
        }
        if (group.length < 2) continue;
        const members = group.map((index) => slots[index]).sort((a, b) => a.y0 - b.y0);
        const minSlotX0 = Math.min(...members.map((m) => m.x0));
        const maxSlotX1 = Math.max(...members.map((m) => m.x1));
        const anchorLeft = Math.max(0, minSlotX0 - 1);
        const anchorRight = Math.min(width - 1, maxSlotX1 + 1);

        const scanStripRow = (y: number): { left: number; right: number } | null => {
          const row = y * width;
          if (out[row + anchorLeft] < 128 || out[row + anchorRight] < 128) return null;
          let x = anchorLeft;
          while (x >= 0 && out[row + x] >= 128 && anchorLeft - x <= stripMaxW) x--;
          if (x < 0 || anchorLeft - x > stripMaxW) return null;
          const left = x + 1;
          let end = anchorRight;
          const cap = Math.min(width - 1, left + stripMaxW - 1);
          while (end < cap && out[row + end + 1] >= 128) end++;
          return { left, right: end + 1 };
        };

        const topY = members[0].y0;
        const bottomY = members[members.length - 1].y1;
        const rows: { y: number; left: number; right: number }[] = [];
        for (let y = topY; y <= bottomY; y++) {
          const info = scanStripRow(y);
          if (info) rows.push({ y, ...info });
        }
        if (rows.length < (bottomY - topY + 1) * 0.6) continue;
        let steps = 0;
        for (let y = topY - 1; y >= 0 && steps < maxExtend; y--, steps++) {
          const info = scanStripRow(y);
          if (!info) break;
          rows.push({ y, ...info });
        }
        steps = 0;
        for (let y = bottomY + 1; y < height && steps < maxExtend; y++, steps++) {
          const info = scanStripRow(y);
          if (!info) break;
          rows.push({ y, ...info });
        }

        // Tighten the right edge so a leg that the strip happens to touch is
        // not trimmed: stop where pixels are closer to the garment fabric than
        // to the neutral stand-strip colour.
        const stripSamples: number[] = [];
        const leftLimit = minSlotX0;
        for (const r of rows) {
          const row = r.y * width;
          for (let x = r.left; x < leftLimit; x++) {
            if (out[row + x] < 128) continue;
            const p = 4 * (row + x);
            stripSamples.push(rgba[p], rgba[p + 1], rgba[p + 2]);
          }
        }
        let stripColor: [number, number, number] | null = null;
        if (stripSamples.length >= 12 && fabric) {
          const sampleCount = stripSamples.length / 3;
          const med = (offset: number) => {
            const values = new Array<number>(sampleCount);
            for (let i = 0; i < sampleCount; i++) values[i] = stripSamples[3 * i + offset];
            values.sort((a, b) => a - b);
            return values[sampleCount >> 1];
          };
          stripColor = [med(0), med(1), med(2)];
        }
        if (stripColor && fabric) {
          const margin = 8;
          for (const r of rows) {
            const row = r.y * width;
            let end = anchorRight;
            const cap = Math.min(width - 1, r.left + stripMaxW - 1);
            let next = end + 1;
            while (next <= cap) {
              if (out[row + next] < 128) break;
              const p = 4 * (row + next);
              const dr = rgba[p] - fabric[0];
              const dg = rgba[p + 1] - fabric[1];
              const db = rgba[p + 2] - fabric[2];
              const sr = rgba[p] - stripColor[0];
              const sg = rgba[p + 1] - stripColor[1];
              const sb = rgba[p + 2] - stripColor[2];
              const fabricDistSq = dr * dr + dg * dg + db * db;
              const stripDistSq = sr * sr + sg * sg + sb * sb;
              if (fabricDistSq + margin * margin < stripDistSq) break;
              end = next;
              next++;
            }
            r.right = end + 1;
          }
        }
        for (const r of rows) {
          const row = r.y * width;
          for (let x = r.left; x < r.right; x++) {
            const i = row + x;
            if (out[i] < 128 || removed[i]) continue;
            out[i] = 0;
            removed[i] = 1;
            stats.standRemoved++;
          }
        }
      }
    }
  }

  // ---- 4. Clear soft halo around removed areas ---------------------------
  let removedAny = false;
  for (let i = 0; i < count; i++) {
    if (removed[i]) {
      removedAny = true;
      break;
    }
  }
  if (removedAny) {
    const clearRadius = Math.max(3, Math.round(maxSide / opts.haloRadiusDivisor));
    const toRemoved = distanceTo(removed, width, height);
    const haloColorSq = opts.haloColorTolerance ** 2;
    const backdropCheck = (i: number) => {
      if (!backdrop) return false;
      const p = 4 * i;
      const dr = rgba[p] - backdrop[0];
      const dg = rgba[p + 1] - backdrop[1];
      const db = rgba[p + 2] - backdrop[2];
      return dr * dr + dg * dg + db * db <= haloColorSq;
    };
    for (let i = 0; i < count; i++) {
      if (out[i] <= 0 || out[i] >= 250 || toRemoved[i] > clearRadius) continue;
      // Faint alpha is invisible anyway; stronger antialiased pixels are only
      // cleared when they still carry the backdrop colour. This keeps colour
      // stripes and prints that touch the silhouette edge intact.
      if (out[i] >= 128 && !backdropCheck(i)) continue;
      out[i] = 0;
      stats.haloCleared++;
    }
  }

  stats.removed =
    stats.backdropRemoved + stats.prunedRemoved + stats.skinRemoved + stats.standRemoved + stats.haloCleared;
  return { alpha: out, stats };
}

// A stand can remain connected to the crotch after the dotted pixels
// disappear. Require two sustained legs, an open gap below the rod and
// a narrow, nearly vertical third run above it. Work per isolated piece.
export function clearStandTip(alpha: Uint8ClampedArray, w: number, h: number) {
  if (h < 1.4 * w || w < 80) return;
  const rows: [number, number, number][] = [];
  let open = 0;
  let missing = 0;
  for (let y = h - 1; y >= h * 0.44; y--) {
    const start = y * w;
    const runs: [number, number][] = [];
    for (let x = 0; x < w;) {
      if (alpha[start + x] < 48) { x++; continue; }
      const left = x++;
      while (x < w && alpha[start + x] >= 48) x++;
      if (x - left >= 2) runs.push([left, x]);
    }
    const legs = runs.filter(([l, r]) => r - l >= w * 0.14);
    if (legs.length !== 2 || legs[0][1] > w * .55 || legs[1][0] < w * .45) {
      if (rows.length) break;
      open = 0;
      continue;
    }
    const gap = runs.filter(([l,r]) => l > legs[0][1] && r < legs[1][0]);
    if (!gap.length) {
      if (!rows.length) open++;
      else if (++missing > h * .012) break;
      continue;
    }
    if (open < h * .05 || gap.length !== 1) break;
    const [l, r] = gap[0];
    if (r - l > w * .085 || Math.abs((l+r)/2 - w/2) > w * .10) break;
    if (rows.length && Math.abs(l+r - rows[0][1] - rows[0][2]) > w * .065) break;
    rows.push([start, l, r]);
    missing = 0;
  }
  if (rows.length < h * .025) {
    clearJoinedStand(alpha, w, h);
    return;
  }
  for (const [start, l, r] of rows) alpha.fill(0, start + l, start + r);
}

// When the rod touches one leg, look for a sudden step in the gap and
// repeated perforations. Continue the two inner seams only to their meeting
// point, leaving a small margin on each side to protect the fabric.
function clearJoinedStand(alpha: Uint8ClampedArray, w: number, h: number) {
  if (h < 2 * w) return;
  const mid = Math.floor(w / 2);
  const span = Math.round(.22 * w);
  function gap(y: number) {
    let l = mid, r = mid;
    while (l > 0 && alpha[y*w+l-1] < 48) l--;
    while (r < w && alpha[y*w+r] < 48) r++;
    return [l,r];
  }
  for (let y = Math.floor(h*.87); y > h*.5; y--) {
    const [l,r] = gap(y);
    if (r-l < .08*w || r-l > .23*w || l < .32*w || r > .68*w) continue;
    const [a,b] = gap(y + span);
    const dl = (l-a)/span, dr = (b-r)/span;
    if (dl < .03 || dr < .03 || dl > .25 || dr > .25) continue;
    const [u,v] = gap(y-4);
    if (v-u > (r-l)*.48) continue;
    const length = Math.min(Math.floor((r-l)/(dl+dr)), Math.round(w*.42));
    let dotted = false;
    for (let x=l+4; x<r-4 && !dotted; x++) {
      let changes = 0, filled = false;
      for (let d=1; d<length && x>l+dl*d && x<r-dr*d; d++) {
        const solid = alpha[(y-d)*w+x] >= 128;
        if (solid !== filled) changes++;
        filled = solid;
      }
      dotted = changes >= 5;
    }
    if (!dotted) continue;
    for (let d=1; d<length; d++) {
      const start = (y-d)*w;
      alpha.fill(0, start+Math.ceil(l+dl*d)+1, start+Math.floor(r-dr*d)-1);
    }
    return;
  }
}
