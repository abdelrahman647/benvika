import { expect, it } from "vitest";
import { refineMask } from "./refineMask";
import { findRegions } from "./regions";

function scene(fabric:(x:number)=>boolean, prediction:(x:number)=>number, shade=30, background=230) {
  const pixels = new Uint8ClampedArray(36*20*4);
  const mask = new Uint8ClampedArray(pixels.length);
  for(let i=0; i<pixels.length;i+=4) {
    const x=(i/4)%36;
    pixels.fill(fabric(x)?shade:background,i,i+3);
    mask[i+3]=prediction(x);
  }
  refineMask(pixels,mask,36,20);
  return pixels;
}

it("removes a one-pixel background rim without whitening a dark sleeve",()=>{
  const data=scene(x=>x<18,x=>x<19?255:0);
  expect(data.slice(17*4,19*4)).toEqual(new Uint8ClampedArray([30,30,30,255,230,230,230,0]));
});
it("recovers a clipped white cuff against a dark background",()=>{
  const data=scene(x=>x<18,x=>x<17?255:0,250,32);
  expect(data[17*4+3]).toBe(255);
  expect(data[18*4+3]).toBe(0);
});
it("preserves separation and clears a faint shadow bridge",()=>{
  const data=scene(x=>x<14 || x>21,x=>x<14 || x>21?255:100);
  expect(findRegions(data,36,20).regions).toHaveLength(2);
});
it("falls back to model confidence on low contrast fabrics",()=>{
  const data=scene(x=>x<18,x=>x<18?255:0,90,92);
  expect(data[17*4+3]).toBe(255);
  expect(data[18*4+3]).toBe(0);
});
