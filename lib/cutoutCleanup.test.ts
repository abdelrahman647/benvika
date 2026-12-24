import { describe, expect, it } from "vitest";
import { cleanCutout, clearStandTip, looksLikeSkin } from "./cutoutCleanup";

type Point = [number, number];

function createScene(width = 200, height = 200) {
  const data = new Uint8ClampedArray(width * height * 4);
  // Transparent white backdrop so border sampling finds white.
  for (let i = 0; i < width * height; i++) {
    data[4 * i] = 255;
    data[4 * i + 1] = 255;
    data[4 * i + 2] = 255;
    data[4 * i + 3] = 0;
  }
  function rect(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    [r, g, b]: [number, number, number],
    a = 255,
  ) {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = 4 * (y * width + x);
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = a;
      }
    }
  }
  const alphaAt = (x: number, y: number) => data[4 * (y * width + x) + 3];
  return { data, width, height, rect, alphaAt };
}

const NAVY: [number, number, number] = [24, 34, 59];
const WHITE: [number, number, number] = [255, 255, 255];
const SKIN: [number, number, number] = [200, 150, 120];

describe("looksLikeSkin", () => {
  it("matches hand skin and rejects dark cloth, orange puffer fabric and cream prints", () => {
    expect(looksLikeSkin(...SKIN)).toBe(true);
    expect(looksLikeSkin(24, 34, 59)).toBe(false);
    expect(looksLikeSkin(230, 111, 70)).toBe(false);
    expect(looksLikeSkin(245, 240, 222)).toBe(false);
  });
});

describe("cleanCutout", () => {
  it("removes edge-connected backdrop fringe but preserves an interior white print", () => {
    const scene = createScene();
    scene.rect(40, 70, 160, 180, NAVY);
    scene.rect(60, 65, 140, 70, WHITE); // backdrop-coloured strip at the silhouette edge
    scene.rect(90, 100, 130, 115, WHITE); // white print inside the garment

    const result = cleanCutout(scene.data, scene.width, scene.height);

    expect(result.stats.backdropRemoved).toBeGreaterThan(0);
    // Fringe connected to the background is gone.
    expect(result.alpha[66 * scene.width + 80]).toBe(0);
    // Print enclosed by dark fabric is untouched.
    expect(result.alpha[107 * scene.width + 100]).toBe(255);
    // Garment body stays.
    expect(result.alpha[150 * scene.width + 100]).toBe(255);
    // Input buffer is not mutated.
    expect(scene.alphaAt(80, 66)).toBe(255);
  });

  it("removes thin hooks and dotted poles while keeping collar corners near the core", () => {
    const scene = createScene();
    scene.rect(50, 80, 150, 170, NAVY);
    scene.rect(99, 40, 102, 80, NAVY); // thin hook
    scene.rect(94, 14, 106, 26, NAVY); // thick dot of a dotted stand

    const result = cleanCutout(scene.data, scene.width, scene.height);

    expect(result.stats.prunedRemoved).toBeGreaterThan(0);
    expect(result.alpha[50 * scene.width + 100]).toBe(0);
    expect(result.alpha[70 * scene.width + 100]).toBe(0);
    expect(result.alpha[19 * scene.width + 100]).toBe(0);
    // Collar/cuff edges attached to the surviving core are preserved.
    expect(result.alpha[82 * scene.width + 60]).toBe(255);
    expect(result.alpha[168 * scene.width + 149]).toBe(255);
  });

  it("removes an exterior hand but keeps skin-coloured prints away from the edge", () => {
    const scene = createScene(240, 240);
    scene.rect(40, 80, 200, 200, NAVY);
    scene.rect(170, 55, 220, 100, SKIN); // hand holding the item, touching the outside edge
    scene.rect(70, 120, 100, 140, SKIN); // skin-toned print inside the garment

    const result = cleanCutout(scene.data, scene.width, scene.height);

    expect(result.stats.skinRemoved).toBeGreaterThan(500);
    expect(result.alpha[75 * scene.width + 195]).toBe(0); // hand
    expect(result.alpha[130 * scene.width + 85]).toBe(255); // inner skin-toned print
    expect(result.alpha[190 * scene.width + 60]).toBe(255); // garment body
  });

  it("skips extra cleanup when fabric and backdrop colours are too similar", () => {
    const scene = createScene(160, 160);
    scene.rect(30, 50, 130, 130, [246, 244, 238]); // cream garment on a white wall
    scene.rect(55, 44, 105, 50, WHITE); // leftover backdrop strip connected to the edge

    const result = cleanCutout(scene.data, scene.width, scene.height);

    expect(result.stats.skipped).toContain("similar-fabric-and-backdrop");
    expect(result.stats.removed).toBe(0);
    expect(result.alpha[47 * scene.width + 70]).toBe(255);
    expect(result.alpha[90 * scene.width + 80]).toBe(255);
  });

  it("skips cleanup when too much of the garment matches the backdrop", () => {
    const scene = createScene(200, 200);
    scene.rect(40, 40, 160, 170, NAVY);
    scene.rect(50, 50, 150, 110, WHITE); // large white panel (40% of garment) matching the wall

    const result = cleanCutout(scene.data, scene.width, scene.height);

    expect(result.stats.closeToBackdropShare).toBeGreaterThan(0.25);
    expect(result.stats.skipped).toContain("similar-fabric-and-backdrop");
    expect(result.stats.removed).toBe(0);
    expect(result.alpha[80 * scene.width + 100]).toBe(255);
  });

  it("never prunes a garment that is only a thin strap", () => {
    const scene = createScene(160, 160);
    scene.rect(79, 40, 82, 120, NAVY);

    const result = cleanCutout(scene.data, scene.width, scene.height);

    expect(result.stats.prunedRemoved).toBe(0);
    expect(result.stats.skipped).toContain("prune");
    expect(result.alpha[80 * scene.width + 80]).toBe(255);
    expect(result.alpha[40 * scene.width + 80]).toBe(255);
  });

  it("removes a perforated stand strip while keeping the garment legs it runs between", () => {
    const scene = createScene(400, 400);
    scene.rect(40, 80, 170, 360, NAVY); // left leg
    scene.rect(180, 80, 210, 360, [23, 25, 36]); // stand strip touching the right leg
    scene.rect(210, 80, 340, 360, NAVY); // right leg
    scene.rect(192, 150, 200, 170, WHITE, 0); // two enclosed slots
    scene.rect(192, 210, 200, 230, WHITE, 0);

    const result = cleanCutout(scene.data, scene.width, scene.height, {
      standStripWidthFraction: 0.08,
      pruneRadiusFraction: 0,
    });

    expect(result.stats.standRemoved).toBeGreaterThan(0);
    // Strip is gone at both slot rows and in the rows between them.
    for (const y of [85, 160, 200, 220, 350]) {
      for (let x = 180; x <= 209; x++) {
        expect(result.alpha[y * scene.width + x]).toBe(0);
      }
    }
    // The two garment legs are intact.
    expect(result.alpha[200 * scene.width + 100]).toBe(255);
    expect(result.alpha[200 * scene.width + 300]).toBe(255);
  });

  it("clears translucent halo pixels around a removed protrusion", () => {
    const scene = createScene();
    scene.rect(40, 80, 160, 180, NAVY);
    scene.rect(90, 55, 110, 70, WHITE, 120); // soft white halo around the hook
    scene.rect(99, 60, 101, 80, NAVY); // thin hook over the halo

    const result = cleanCutout(scene.data, scene.width, scene.height);

    expect(result.stats.prunedRemoved).toBeGreaterThan(0);
    expect(result.stats.haloCleared).toBeGreaterThan(0);
    expect(result.alpha[60 * scene.width + 97]).toBe(0);
    expect(result.alpha[160 * scene.width + 100]).toBe(255);
  });

  it("clears translucent halo pixels without eating coloured stripes beside a removed hook", () => {
    const scene = createScene();
    scene.rect(40, 80, 160, 180, NAVY);
    // A coloured stripe at the garment edge; old halo clearing removed it.
    scene.rect(92, 80, 99, 88, [220, 40, 40], 230);
    scene.rect(99, 60, 101, 80, NAVY); // thin hook touching the stripe

    const result = cleanCutout(scene.data, scene.width, scene.height);

    expect(result.alpha[81 * scene.width + 95]).toBe(230);
    expect(result.alpha[84 * scene.width + 95]).toBe(230);
    expect(result.alpha[70 * scene.width + 100]).toBe(0);
  });

  it("removes a backdrop-coloured protrusion deeper than the shallow rim when it is reached from the edge", () => {
    const scene = createScene(200, 200);
    scene.rect(40, 80, 160, 180, NAVY);
    scene.rect(20, 100, 40, 106, WHITE); // thin white hanger arm sticking out to the frame edge

    const result = cleanCutout(scene.data, scene.width, scene.height);

    expect(result.alpha[103 * scene.width + 30]).toBe(0);
    expect(result.alpha[130 * scene.width + 100]).toBe(255);
  });
});

it("clears a narrow stand above an open leg gap and keeps wider fabric", () => {
  for (const width of [6, 12]) {
    const mask = new Uint8ClampedArray(100 * 200);
    for (let i = 0; i < 20000; i += 100) {
      mask.fill(255, i + 12, i + 40);
      mask.fill(255, i + 60, i + 87);
      if (i < 14000) mask.fill(255, i + 50 - width/2, i + 50 + width/2);
    }
    clearStandTip(mask, 100, 200);
    expect(mask[12050]).toBe(width === 6 ? 0 : 255);
    expect(mask[12039]).toBe(255);
    expect(mask[12060]).toBe(255);
  }
});

it("requires perforations to trim a stand that touches one leg", () => {
  for (const dotted of [true, false]) {
    const mask = new Uint8ClampedArray(200 * 550);
    for (let y = 0; y < 550; y++) {
      const offset = y * 200;
      const gap = Math.max(0, Math.floor((y-300)/6));
      mask.fill(255, offset+10, offset+100-gap);
      mask.fill(255, offset+100+gap, offset+190);
      if (y < 384) mask.fill(255, offset+98, offset+116);
      if (dotted && (y === 366 || y === 352)) mask[offset+102] = 0;
    }
    clearStandTip(mask, 200, 550);
    expect(mask[375*200+102]).toBe(dotted ? 0 : 255);
    expect(mask[375*200+113]).toBe(255);
  }
});
