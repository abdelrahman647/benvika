import { expect, it } from "vitest";
import { colorHistogram, swatch } from "./garmentColor";
import { sizes, closestSizes, normalizeTag, sizeChart } from "./sizeChart";
import { details } from "../app/inventory/details";

it("matches all seven sizes in inventory and the chart", () => {
  expect(sizes).toEqual(["XXS","XS","S","M","L","XL","XXL"]);
  for (const row of sizeChart) {
    expect(closestSizes(row.chestWidthCm,row.lengthCm)).toEqual([row]);
    const data = new FormData();
    data.set("name","Top");
    data.set("size", row.size);
    data.set("color","Black");
    data.set("price","200");
    expect(details(data)?.p_size).toBe(row.size);
  }
});
it("keeps ties and declines outliers and mismatched proportions", () => {
  expect(closestSizes(42,65).map(x => x.size)).toEqual(["XXS","XS"]);
  expect(closestSizes(40,76)).toEqual([]);
  expect(closestSizes(70,80)).toEqual([]);
});
it("accepts tag aliases and rejects unsupported sizes", () => {
  expect(normalizeTag("2xs")).toBe("XXS");
  expect(normalizeTag(" 2-XL ")).toBe("XXL");
  expect(normalizeTag("3XL")).toBe("");
});
it.each([
  ["Black", 0,0,0],["White",255,255,255],["Blue",20,70,210],
  ["Red",255,0,0],["Grey",130,130,130],["Navy",18,36,75]
] as const)("recognizes %s while excluding edge pixels", (name,r,g,b) => {
  const h = colorHistogram();
  for (let i=0;i<100;i++) h.sample(new Uint8ClampedArray([255,200,30,120]),0);
  expect(h.result()).toBe("");
  for (let i=0;i<20;i++) h.sample(new Uint8ClampedArray([r,g,b,255]),0);
  expect(h.result()).toBe(name);
  expect(swatch(name)).toMatch(/^#[0-9a-f]{6}$/);
});
it("detects patterned pieces independently", () => {
  const a = colorHistogram(), b = colorHistogram();
  for (let i=0;i<20;i++) {
    for (const c of [[255,0,0],[0,0,255],[0,0,0]]) a.sample(new Uint8ClampedArray([...c,255]),0);
    b.sample(new Uint8ClampedArray([255,255,255,255]),0);
  }
  expect(a.result()).toBe("Multicolor");
  expect(b.result()).toBe("White");
});
