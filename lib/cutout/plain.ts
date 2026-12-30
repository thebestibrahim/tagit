/**
 * The simple way to clear a background: by its colour, in the browser. It only
 * copes with a plain one, so it's the spare for when the server can't answer.
 */

import { itemBox, type Box } from "./pixels";

/**
 * Clear the background of RGBA pixels in place and return the item's bounds, or
 * null when no item stands out. The background is whatever connects to the
 * photo's edges and is within `strength` of their typical colour, plus the soft
 * shadow the item casts on it: the same hue, darker, and fading without a hard
 * edge. An item of that hue is safe, because its outline is a hard edge.
 */
export function clearBackground(px: Uint8ClampedArray, w: number, h: number, strength = 42): Box | null {
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) edge.push(y * w, y * w + w - 1);

  // An edge that is already see-through means the photo is a cut-out already.
  const alreadyCut = edge.some((i) => px[i * 4 + 3] < 20);
  if (!alreadyCut) {
    const median = (o: number) => edge.map((i) => px[i * 4 + o]).sort((a, b) => a - b)[edge.length >> 1];
    const [r, g, b] = [median(0), median(1), median(2)];
    const seen = new Uint8Array(w * h);
    const stack: number[] = [];
    const light = r + g + b + 1;
    const isShadow = (i: number, from: number) => {
      const [pr, pg, pb] = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
      const sum = pr + pg + pb + 1;
      if (sum > light || sum < light * 0.45) return false;
      if (Math.abs(pr / sum - r / light) + Math.abs(pg / sum - g / light) + Math.abs(pb / sum - b / light) > 0.035) return false;
      return Math.abs(sum - (px[from * 4] + px[from * 4 + 1] + px[from * 4 + 2] + 1)) < strength * 0.5;
    };
    const visit = (i: number, from = i) => {
      if (seen[i]) return;
      const gap = Math.hypot(px[i * 4] - r, px[i * 4 + 1] - g, px[i * 4 + 2] - b);
      if (gap >= strength && (from === i || !isShadow(i, from))) return;
      seen[i] = 1;
      stack.push(i);
    };
    edge.forEach((i) => visit(i));
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      if (x > 0) visit(i - 1, i);
      if (x < w - 1) visit(i + 1, i);
      if (i >= w) visit(i - w, i);
      if (i < w * (h - 1)) visit(i + w, i);
    }
    for (let i = 0; i < w * h; i++) if (seen[i]) px[i * 4 + 3] = 0;
  }

  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = px[i * 4 + 3];
  const box = itemBox(alpha, w, h);
  if (!box) return null;
  // Still touching every edge: a patterned background survived, not an item.
  if (!alreadyCut && box.width >= w - 2 && box.height >= h - 2) return null;
  return box;
}
