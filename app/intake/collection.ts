import { closestSizes } from "../../lib/sizeChart";

// Upright tops only, laid flat with sleeves separated from the torso.
// Measure the middle foreground run below the armholes, not the sleeve span.
export function measureTop(mask: Uint8ClampedArray, w:number, h:number, frameWidth:number) {
  const widths:number[] = [];
  const mid = Math.floor(w/2);
  for(let k=35;k<=60;k++) {
    const row = Math.floor(h*k/100)*w;
    if(mask[row+mid]<128) continue;
    let l=mid, r=mid;
    while(l>0 && mask[row+l-1]>=128) l--;
    while(r<w && mask[row+r]>=128) r++;
    widths.push(r-l);
  }
  widths.sort((a,b)=>a-b);
  const chest=widths[Math.floor(widths.length/2)];
  if(widths.length<21 || widths[19]-widths[5]>chest*.10 || chest/h<.5 || chest/h>1.05) return;
  // Ignore a raised hood or hook by measuring down from each shoulder.
  const lengths:number[]=[];
  for(const offset of [-.32,-.24,.24,.32]) {
    const x=Math.round(mid+offset*chest);
    let start=0,end=h-1;
    while(start<h && mask[start*w+x]<128) start++;
    while(end>start && mask[end*w+x]<128) end--;
    lengths.push(end-start+1);
  }
  if(Math.min(...lengths)<h*.68 || Math.max(...lengths)-Math.min(...lengths)>h*.07) return;
  return {width:chest/frameWidth,length:lengths.reduce((a,b)=>a+b,0)/(4*frameWidth)};
}

export function estimate(ratios:ReturnType<typeof measureTop>, cm:number) {
  if(!ratios || !Number.isFinite(cm) || cm<=0) return;
  const width=ratios.width*cm, length=ratios.length*cm;
  const matches=closestSizes(width,length);
  return {width,length,size:matches.length===1?matches[0].size:""};
}

export type Point = {x:number;y:number};
export function frameWidth(points:Point[], cm:number, aspect:number) {
  if(points.length!==2 || !(cm>0 && cm<=500) || !(aspect>0)) return 0;
  const [a,b]=points;
  const distance=Math.hypot(a.x-b.x,(a.y-b.y)/aspect);
  return distance>=.08 ? cm/distance : 0;
}

// Cleanup may remove a hand or stand on just one side. Recenter the
// measurement window on the surviving garment without rescaling the photo.
export function measureVisibleTop(mask:Uint8ClampedArray, stride:number, frameWidth:number,
  box:{left:number;top:number;width:number;height:number}) {
  const {left,top,width,height}=box;
  if (width===stride && height*stride===mask.length) return measureTop(mask,stride,height,frameWidth);
  const visible=new Uint8ClampedArray(width*height);
  for(let y=0;y<height;y++){
    const start=(top+y)*stride+left;
    visible.set(mask.subarray(start,start+width),y*width);
  }
  return measureTop(visible,width,height,frameWidth);
}
