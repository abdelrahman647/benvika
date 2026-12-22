import {expect,it} from 'vitest';
import {estimate,measureTop} from './collection';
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
