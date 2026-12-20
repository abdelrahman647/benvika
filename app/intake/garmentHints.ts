export type GarmentHints = { category: string; colors: string[]; warning: string };

export function photoHints(alpha: Uint8ClampedArray, w: number, h: number, clipped: boolean, colors: string[]) {
  let left = w, right = -1, top = h, bottom = -1, area = 0;
  for (let i=0; i<alpha.length; i++) {
    if (alpha[i] < 48) continue;
    const x = i % w, y = Math.floor(i / w);
    left = Math.min(left,x);
    right = Math.max(right,x);
    top = Math.min(top,y);
    bottom = Math.max(bottom,y);
    area++;
  }
  if (!area) throw new Error("No visible garment. Try a contrasting background.");
  const width = right-left+1, height = bottom-top+1;
  const coverage = area / (width * height);
  const warning = clipped ? "An edge touches the photo frame. Check the sleeves and hem." :
    coverage < .19 || coverage > .96 ? "Check the outline. Try a plain, contrasting background." :
    Math.min(width,height) < 140 ? "Small photo. Move closer for sharper detail." : "";

  // Test for a sustained opening between two legs. Avoid inferring fabric,
  // brand or physical size from pixels.
  let split = 0;
  for (let i=0; i<10; i++) {
    const row = (top + Math.floor(height*(.63 + i*.032))) * w + left;
    let a=0, b=0, center=0;
    for (let x=0; x<width; x++) {
      if (alpha[row+x] < 128) continue;
      if (x < width*.45) a++;
      else if (x > width*.55) b++;
      else center++;
    }
    if (a > width*.10 && b > width*.10 && center < width*.045) split++;
  }
  let category = "";
  if (!warning) {
    if (split >= 6) category = height > 2.65*width ? "Set" : height > width ? "Trousers" : "Shorts";
    else if (height < 1.45*width && height > .5*width) category = "Top";
  }
  return { left, top, width, height, hints: { category, colors, warning } };
}

export function suggestedName(color: string, category: string) {
  return [color.trim(),category].filter(Boolean).join(" ").slice(0,120);
}
