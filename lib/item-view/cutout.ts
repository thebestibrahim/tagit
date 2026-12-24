/**
 * Lift an item off a plain background, in the browser, and crop to it. The
 * viewer builds the item's shape from these outlines, so the background has to
 * go before the photo is uploaded.
 */

const MAX_EDGE = 1600;
const MAX_BYTES = 4 * 1024 * 1024; // the upload route sits behind a 4.5 MB request limit
export const DEFAULT_STRENGTH = 42;

export function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function context2d(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser can't edit photos.");
  return ctx;
}

/**
 * Clear the background of RGBA pixels in place and return the item's bounds, or
 * null when no item stands out. The background is whatever connects to the
 * photo's edges and is within `strength` of their typical colour, plus the soft
 * shadow the item casts on it: the same hue, darker, and fading without a hard
 * edge. An item of that hue is safe, because its outline is a hard edge.
 */
export function clearBackground(px: Uint8ClampedArray, w: number, h: number, strength: number) {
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

  const cols = new Uint32Array(w);
  const rows = new Uint32Array(h);
  let count = 0;
  for (let i = 0; i < w * h; i++) {
    if (px[i * 4 + 3] <= 128) continue;
    cols[i % w]++;
    rows[Math.floor(i / w)]++;
    count++;
  }
  if (count < w * h * 0.01) return null;
  // Ignore stray specks: a line counts once it holds more than two item pixels.
  const first = (a: Uint32Array) => a.findIndex((v) => v > 2);
  const last = (a: Uint32Array) => a.length - 1 - Array.from(a).reverse().findIndex((v) => v > 2);
  const [left, top] = [first(cols), first(rows)];
  if (left < 0 || top < 0) return null;
  const box = { left, top, width: last(cols) - left + 1, height: last(rows) - top + 1 };
  // Still touching every edge: a patterned background survived, not an item.
  if (!alreadyCut && box.width >= w - 2 && box.height >= h - 2) return null;
  return box;
}

/** The item from a photo as a small see-through image, or null if it can't be found. */
export async function cutOut(photo: Blob, strength = DEFAULT_STRENGTH): Promise<Blob | null> {
  const bitmap = await createImageBitmap(photo);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = makeCanvas(bitmap.width * scale, bitmap.height * scale);
  const ctx = context2d(canvas);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const box = clearBackground(image.data, canvas.width, canvas.height, strength);
  if (!box) return null;
  ctx.putImageData(image, 0, 0);

  const out = makeCanvas(box.width, box.height);
  context2d(out).drawImage(canvas, -box.left, -box.top);
  // Browsers that can't write WebP fall back to PNG here, which is also accepted
  // but much bigger, so it may need to shrink to fit the upload limit.
  let sized = out;
  for (;;) {
    const blob = await new Promise<Blob | null>((resolve) => sized.toBlob(resolve, "image/webp", 0.9));
    if (!blob || blob.size <= MAX_BYTES) return blob;
    const smaller = makeCanvas(sized.width * 0.8, sized.height * 0.8);
    context2d(smaller).drawImage(sized, 0, 0, smaller.width, smaller.height);
    sized = smaller;
  }
}
