import {expect,it} from 'vitest';
import {estimate,measureTop,frameWidth,measureVisibleTop} from './collection';
it('ignores separated sleeves and uses the actual frame scale',()=>{
  const mask=new Uint8ClampedArray(200*140);
  for(let y=0;y<140;y++){
    mask.fill(255,200*y+48,200*y+152);
    mask.fill(255,200*y,200*y+26);
  }
  const ratios=measureTop(mask,200,140,200);
  expect(estimate(ratios,100)).toEqual({width:52,length:70,size:"M"});
  expect(estimate(ratios,0)).toBeUndefined();
  expect(estimate(ratios,150)?.size).toBe("");
  expect(measureTop(mask.fill(0),200,140,200)).toBeUndefined();
});
it('does not guess on chart boundaries',()=>{
  expect(estimate({width:.54,length:.71},100)?.size).toBe("");
});
it("calibrates horizontal and vertical ruler marks on a landscape photo",()=>{
  expect(frameWidth([{x:0,y:0},{x:.25,y:0}],30,2)).toBe(120);
  expect(frameWidth([{x:0,y:0},{x:0,y:.5}],30,2)).toBe(120);
  expect(frameWidth([{x:0,y:0},{x:.01,y:0}],30,2)).toBe(0);
});
it("keeps the tape scale after removing an off-center hanger",()=>{
  const mask=new Uint8ClampedArray(200*210);
  for(let y=70;y<210;y++)mask.fill(255,y*200+90,y*200+194);
  const ratios=measureVisibleTop(mask,200,200,{left:90,top:70,width:104,height:140});
  expect(estimate(ratios,100)).toEqual({width:52,length:70,size:"M"});
});
