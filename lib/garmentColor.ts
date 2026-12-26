import calibration from "./colorCalibration.json";
const learned:Record<string, number[]> = calibration;
// Representative fabric shades. Pool similar shades before choosing a winner.
const shades: Record<string, number[]> = {
  Black: [0x171719, 0x343437], Grey: [0x55565a, 0x898988, 0xbababc],
  White: [0xeeeeee], Cream: [0xfff3ce], Beige: [0xd6bc98, 0xe4d3b2],
  Brown: [0x573329, 0x8d5632, 0xb47c4d], Red: [0xd01c27, 0xff413a],
  Burgundy: [0x741627], Orange: [0xf57822], Yellow: [0xffde21, 0xd5aa13],
  Green: [0x194b36, 0x238849, 0x57bc47, 0x00ff00], Olive: [0x7a803b],
  Mint: [0xa2eac7], Teal: [0x118181], Turquoise: [0x26d7d4],
  Navy: [0x182848, 0x122566], Blue: [0x124aba, 0x0000ff, 0x4277ac, 0x65aade],
  "Light blue": [0xb4daf6], Purple: [0x692380, 0x9634db, 0xb4a0df],
  Pink: [0xf78eba, 0xffc6d2, 0xe42c91],
};
const palette = Object.entries(shades).flatMap(([name, colors]) =>
  [...colors, ...(learned[name] ?? [])].map(c => ({name, r:c >> 16, g:(c >> 8) & 255, b:c & 255})));

export function colorHistogram() {
  const counts = new Map<string, number>();
  let samples = 0;
  return {
    sample(data: Uint8ClampedArray, i: number) {
      if (data[i+3] < 220) return;
      const r = data[i], g = data[i+1], b = data[i+2];
      let best = Infinity, shade = "";
      for (const p of palette) {
        const distance = 2*(r-p.r)**2 + 4*(g-p.g)**2 + 3*(b-p.b)**2;
        if (distance < best) { best = distance; shade = p.name; }
      }
      counts.set(shade, (counts.get(shade) ?? 0) + 1);
      samples++;
    },
    colors() {
      const ranked = Array.from(counts).filter(([,n]) => samples >= 10 && n/samples >= .12)
        .sort((a,b) => b[1]-a[1]).map(([name]) => name);
      // Suppress common shading transitions in the optional accent chips.
      const tonalGroups = [
        ["Black", "Grey"], ["Grey", "White"], ["Orange", "Brown"],
        ["Blue", "Light blue"], ["Navy", "Blue"], ["Red", "Burgundy"],
        ["Cream", "White"], ["Beige", "Cream"],
      ];
      return ranked.filter((name, i) => !i ||
        !tonalGroups.some(group => group.includes(ranked[0]) && group.includes(name))
      ).slice(0,2);
    },
    result() {
      const [winner] = Array.from(counts).sort((a,b) => b[1]-a[1]);
      return samples < 10 ? "" : winner[1] / samples <= 0.5 ? "Multicolor" : winner[0];
    }
  };
}

export function swatch(name: string, localize: (color:string)=>string = value=>value) {
  const key = Object.keys(shades).find(k => k.toLowerCase() === name.trim().toLowerCase() || localize(k) === name.trim());
  return key ? "#" + shades[key][0].toString(16).padStart(6, "0") : undefined;
}
