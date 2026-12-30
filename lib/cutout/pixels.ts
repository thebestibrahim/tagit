/** The arithmetic behind a clean cutout. Alphas are one byte per pixel, photos RGBA. */

export type Box = { left: number; top: number; width: number; height: number };

/** The mean of the square around each pixel, `r` out from it, clipped at the sides. */
function boxMean(source: Float32Array, w: number, h: number, r: number): Float32Array {
  const rows = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const at = y * w;
    let sum = 0;
    for (let x = 0; x < Math.min(r, w); x++) sum += source[at + x];
    for (let x = 0; x < w; x++) {
      if (x + r < w) sum += source[at + x + r];
      if (x - r - 1 >= 0) sum -= source[at + x - r - 1];
      rows[at + x] = sum / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1);
    }
  }
  const out = new Float32Array(w * h);
  const sums = new Float64Array(w);
  for (let y = 0; y < Math.min(r, h); y++) for (let x = 0; x < w; x++) sums[x] += rows[y * w + x];
  for (let y = 0; y < h; y++) {
    const [enter, leave] = [y + r, y - r - 1];
    const lines = Math.min(h - 1, y + r) - Math.max(0, y - r) + 1;
    for (let x = 0; x < w; x++) {
      if (enter < h) sums[x] += rows[enter * w + x];
      if (leave >= 0) sums[x] -= rows[leave * w + x];
      out[y * w + x] = sums[x] / lines;
    }
  }
  return out;
}

/** Tighten the soft rim a small mask gets when it's stretched over a big photo. */
export function firmEdges(alpha: Uint8ClampedArray) {
  for (let i = 0; i < alpha.length; i++) alpha[i] = (alpha[i] - 127.5) * 1.6 + 127.5;
}

/** Clear loose bits, in place: anything apart from the item and under 1/200 of its size. A second shoe stays. */
export function dropSpecks(alpha: Uint8ClampedArray, w: number, h: number) {
  const part = new Int32Array(w * h);
  const sizes = [0];
  const stack: number[] = [];
  for (let start = 0; start < part.length; start++) {
    if (part[start] || !alpha[start]) continue;
    const id = sizes.push(0) - 1;
    part[start] = id;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      if (alpha[i] > 128) sizes[id]++;
      const x = i % w;
      for (const next of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (next < 0 || next >= part.length || part[next] || !alpha[next]) continue;
        part[next] = id;
        stack.push(next);
      }
    }
  }
  const least = sizes.reduce((a, b) => Math.max(a, b), 0) / 200;
  for (let i = 0; i < part.length; i++) if (sizes[part[i]] < least) alpha[i] = 0;
}

/** Where the item is, or null when there's too little of it to be one. */
export function itemBox(alpha: Uint8ClampedArray, w: number, h: number): Box | null {
  const cols = new Uint32Array(w);
  const rows = new Uint32Array(h);
  let count = 0;
  for (let i = 0; i < w * h; i++) {
    if (alpha[i] <= 128) continue;
    cols[i % w]++;
    rows[Math.floor(i / w)]++;
    count++;
  }
  if (count < w * h * 0.002) return null;
  // Ignore stray specks: a line counts once it holds more than two item pixels.
  const holds = (n: number) => n > 2;
  const [left, top] = [cols.findIndex(holds), rows.findIndex(holds)];
  if (left < 0 || top < 0) return null;
  return { left, top, width: cols.findLastIndex(holds) - left + 1, height: rows.findLastIndex(holds) - top + 1 };
}

/**
 * Take the old background's colour out of the item's soft edge, in place, by
 * borrowing the colour of the solid item beside it.
 */
export function cleanEdges(photo: Uint8ClampedArray, alpha: Uint8ClampedArray, w: number, h: number, r: number) {
  const n = w * h;
  const solid = new Float32Array(n);
  for (let i = 0; i < n; i++) solid[i] = alpha[i] > 245 ? 1 : 0;
  const weight = boxMean(solid, w, h, r);
  for (let c = 0; c < 3; c++) {
    const tint = new Float32Array(n);
    for (let i = 0; i < n; i++) tint[i] = solid[i] * photo[i * 4 + c];
    const near = boxMean(tint, w, h, r);
    for (let i = 0; i < n; i++) if (alpha[i] > 0 && alpha[i] <= 245 && weight[i] > 0.01) photo[i * 4 + c] = near[i] / weight[i];
  }
}

export type Sides = { left: boolean; right: boolean; top: boolean; bottom: boolean };

/** The sides where the photo cuts the item off: a good length of it runs along them, not just a corner. */
export function cutSides(alpha: Uint8ClampedArray, box: Box, w: number, h: number): Sides {
  const along = (count: number, size: number, at: (i: number) => number) => {
    let touching = 0;
    for (let i = 0; i < count; i++) if (alpha[at(i)] > 128) touching++;
    return touching > size * 0.12;
  };
  return {
    left: along(h, box.height, (y) => y * w + 1),
    right: along(h, box.height, (y) => y * w + w - 2),
    top: along(w, box.width, (x) => w + x),
    bottom: along(w, box.width, (x) => (h - 2) * w + x),
  };
}

/**
 * The part of the photo to show on a new background: a square with the item in
 * the middle and air around it, reaching past the photo where it has to. A side
 * where the photo cuts the item off stays at the frame, so the cut never shows.
 */
export function framing(box: Box, cut: Sides, w: number, h: number): Box {
  // Scan pages crop the top and bottom of a square, so leave more room there.
  const side = Math.max(box.width / 0.8, box.height / 0.62);
  const axis = (start: number, size: number, whole: number, atStart: boolean, atEnd: boolean) => {
    if (atStart && atEnd) return { start: 0, size: whole };
    if (atStart) return { start: 0, size: side };
    if (atEnd) return { start: whole - side, size: side };
    return { start: start + size / 2 - side / 2, size: side };
  };
  const x = axis(box.left, box.width, w, cut.left, cut.right);
  const y = axis(box.top, box.height, h, cut.top, cut.bottom);
  return { left: Math.round(x.start), top: Math.round(y.start), width: Math.round(x.size), height: Math.round(y.size) };
}
