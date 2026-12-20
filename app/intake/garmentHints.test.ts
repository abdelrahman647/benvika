import {describe, it, expect} from 'vitest';
import {photoHints, suggestedName} from './garmentHints';
import {colorHistogram} from '../../lib/garmentColor';

describe('Garment intake', () => {
  const alpha = new Uint8ClampedArray(300*500);
  for (let y=20;y<470;y++) {
    alpha.fill(255,y*300+40,y*300+260);
    if (y>200) alpha.fill(0,y*300+125,y*300+175);
  }
  it('reframes on the visible garment and detects separated legs', () => {
    expect(photoHints(alpha,300,500,false,[])).toMatchObject({
      left:40,top:20,width:220,height:450,hints:{category:'Trousers',warning:''}
    });
  });
  it('suppresses a category when the item is clipped', () => {
    const {hints} = photoHints(alpha,300,500,true,[]);
    expect(hints.category).toBe('');
    expect(hints.warning).toContain('edge');
  });
  it('rejects empty masks', () => {
    expect(()=>photoHints(new Uint8ClampedArray(4),2,2,false,[])).toThrow();
  });
  it('ignores transparent areas and tiny color specks', () => {
    const hist = colorHistogram();
    for (let i=0;i<100;i++) {
      hist.sample(new Uint8ClampedArray([255,255,255,0]),0);
      hist.sample(new Uint8ClampedArray(i<70?[0,0,0,255]:i<98?[0,0,255,255]:[255,0,0,255]),0);
    }
    expect(hist.colors()).toEqual(['Black','Blue']);
    expect(suggestedName(hist.colors().join(' / '),'Jacket')).toBe('Black / Blue Jacket');
    expect(suggestedName('','Top')).toBe('Top');
  });
});

it("avoids suggesting shadows as a second color on orange garments", () => {
  const hist = colorHistogram();
  for (let i=0;i<100;i++) {
    hist.sample(new Uint8ClampedArray(i<66?[245,120,34,255]:i<85?[141,86,50,255]:[23,23,25,255]),0);
  }
  expect(hist.colors()).toEqual(["Orange","Black"]);
});
