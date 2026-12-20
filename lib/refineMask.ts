// Snap the low-resolution prediction to photographic edges. Never use the
// already-composited white preview as evidence for what belongs to the item.
export function refineMask(rgb: Uint8ClampedArray, mask: Uint8ClampedArray, width: number, height: number) {
  const radius = Math.max(3, Math.round(Math.max(width, height) / 110));
  const step = Math.max(1, Math.floor(radius / 3));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const prior = mask[i+3] / 255;
      rgb[i+3] = prior >= 0.5 ? 255 : 0;
      // Only examine a narrow band around the silhouette, including hard
      // prediction edges that are several camera pixels off the actual rim.
      if ((prior < 0.03 || prior > 0.97) &&
          [Math.max(0,x-radius)+y*width, Math.min(width-1,x+radius)+y*width,
           x+Math.max(0,y-radius)*width, x+Math.min(height-1,y+radius)*width]
            .every(j => Math.abs(mask[4*j+3]-mask[i+3]) < 60)) continue;

      let fr=0, fg=0, fb=0, nf=0, br=0, bg=0, bb=0, nb=0;
      for (let dy=-3; dy<=3; dy++) {
        const sy = y + dy*step;
        if (sy < 0 || sy >= height) continue;
        for (let dx=-3; dx<=3; dx++) {
          const sx = x + dx*step;
          if (sx < 0 || sx >= width) continue;
          const j = 4*(sy*width+sx);
          if (mask[j+3] >= 225) {
            fr+=rgb[j]; fg+=rgb[j+1]; fb+=rgb[j+2]; nf++;
          } else if (mask[j+3] <= 30) {
            br+=rgb[j]; bg+=rgb[j+1]; bb+=rgb[j+2]; nb++;
          }
        }
      }
      let score = prior;
      if (nf >= 3 && nb >= 3) {
        br/=nb; bg/=nb; bb/=nb;
        const r=fr/nf-br, g=fg/nf-bg, b=fb/nf-bb;
        const contrast=r*r+g*g+b*b;
        // Ambiguous colors fall back to the model. High contrast allows
        // narrow straps and small gaps to survive the upscaling step.
        if (contrast > 1200) {
          const fraction=((rgb[i]-br)*r+(rgb[i+1]-bg)*g+(rgb[i+2]-bb)*b)/contrast;
          const weight = Math.min(0.86, (contrast-1200)/7200);
          score += weight*(Math.max(0,Math.min(1,fraction))-prior);
        }
      }
      const t = Math.max(0,Math.min(1,(score-0.31)/0.44));
      rgb[i+3] = 255*t*t*(3-2*t);
    }
  }
}
