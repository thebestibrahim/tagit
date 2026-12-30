/**
 * The materials an item can be photographed on, worked out from noise rather
 * than stored as pictures, so any colour works and nothing has to download.
 */

export const TEXTURES = ["painted", "linen", "suede"] as const;
export type Texture = (typeof TEXTURES)[number];

/** A steady random number for a grid point, from -1 to 1. Same every time, so a set of photos matches. */
function grain(x: number, y: number, seed: number) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** Smooth noise with bumps `sx` by `sy` across, added onto `into`. */
function addNoise(into: Float32Array, size: number, sx: number, sy: number, amount: number, seed: number) {
  const cells = Math.ceil(size / sx) + 2;
  const [above, below] = [new Float32Array(cells), new Float32Array(cells)];
  let row = -1;
  for (let y = 0; y < size; y++) {
    const at = Math.floor(y / sy);
    if (at !== row) {
      for (let i = 0; i < cells; i++) {
        above[i] = grain(i, at, seed);
        below[i] = grain(i, at + 1, seed);
      }
      row = at;
    }
    const v = ease(y / sy - at);
    for (let x = 0; x < size; x++) {
      const i = Math.floor(x / sx);
      const u = ease(x / sx - i);
      const top = above[i] + (above[i + 1] - above[i]) * u;
      const bottom = below[i] + (below[i + 1] - below[i]) * u;
      into[y * size + x] += (top + (bottom - top) * v) * amount;
    }
  }
}

/** How much lighter or darker each point of the material is, about -1 to 1, as a square. */
export function materialField(texture: Texture, size: number): Float32Array {
  const field = new Float32Array(size * size);
  // Sizes below are for a square of 2000.
  const s = size / 2000;
  const add = (sx: number, sy: number, amount: number, seed: number) => addNoise(field, size, Math.max(1, sx * s), Math.max(1, sy * s), amount, seed);

  if (texture === "painted") {
    // Clouds of paint pushed about by hand, on a studio canvas.
    const clouds = new Float32Array(size * size);
    [[540, 0.3], [260, 0.3], [120, 0.24], [54, 0.17], [22, 0.1]].forEach(([scale, amount], i) => addNoise(clouds, size, scale * s, scale * s, amount, 11 + i));
    const [dx, dy] = [new Float32Array(size * size), new Float32Array(size * size)];
    for (const [scale, amount, seed] of [[300, 60, 31], [80, 26, 33]]) {
      addNoise(dx, size, scale * s, scale * s, amount * s, seed);
      addNoise(dy, size, scale * s, scale * s, amount * s, seed + 1);
    }
    const inside = (n: number) => Math.min(size - 1, Math.max(0, Math.round(n)));
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      field[i] = clouds[inside(y + dy[i]) * size + inside(x + dx[i])] * 1.15;
    }
    add(4, 4, 0.05, 41);
    add(2, 2, 0.05, 42);
  } else if (texture === "linen") {
    // Threads over and under each other, each a little uneven along its length.
    const [across, down] = [new Float32Array(size * size), new Float32Array(size * size)];
    const thread = 7 * s;
    addNoise(across, size, 130 * s, thread, 0.5, 51);
    addNoise(across, size, 34 * s, thread, 0.25, 52);
    addNoise(down, size, thread, 130 * s, 0.5, 53);
    addNoise(down, size, thread, 34 * s, 0.25, 54);
    // Real cloth never lies perfectly square.
    const [bendX, bendY] = [new Float32Array(size * size), new Float32Array(size * size)];
    addNoise(bendX, size, 60 * s, 240 * s, 4 * s, 57);
    addNoise(bendY, size, 240 * s, 60 * s, 4 * s, 58);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const [cx, cy] = [(x + bendX[i]) / thread + 8, (y + bendY[i]) / thread + 8];
      const over = (Math.floor(cx) + Math.floor(cy)) % 2 === 0;
      const round = Math.sin((over ? cy - Math.floor(cy) : cx - Math.floor(cx)) * Math.PI);
      field[i] = (over ? across[i] : down[i]) * 0.55 + (round - 0.64) * 0.42 + (over ? 0.05 : -0.05);
    }
    add(2, 2, 0.08, 55);
    add(700, 700, 0.16, 56);
  } else {
    // A short nap, stroked in different directions.
    add(460, 460, 0.2, 71);
    add(190, 170, 0.2, 72);
    add(70, 60, 0.15, 73);
    add(9, 6, 0.14, 64);
    add(4, 3, 0.2, 65);
    add(2, 2, 0.18, 66);
  }
  return field;
}

/** Red, green and blue of a "#rrggbb" colour. */
export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Colour a material and light it from above, as opaque RGBA. */
export function dye(field: Float32Array, size: number, color: string): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(size * size * 4);
  const base = rgb(color);
  const most = Math.max(...base, 1);
  const pale = (base[0] * 0.3 + base[1] * 0.59 + base[2] * 0.11) / 255;
  // Pale colours show every mark, dark ones hide them.
  const [depth, lift, peak] = [0.2 - pale * 0.09, 11 - pale * 6, 1.14 - pale * 0.12];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    // A soft pool of light behind the item, falling away to the corners.
    const away = Math.hypot(x / size - 0.5, (y / size - 0.42) * 1.08);
    const gain = (peak - (0.62 - pale * 0.24) * away * away - 0.1 * away) * (1 + field[i] * depth);
    // Shade on a coloured cloth is a deeper colour, not a greyer one.
    const shade = Math.max(0, 1 - gain) * 1.4;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = base[c] * gain * (1 - shade * (1 - base[c] / most)) + field[i] * lift;
    out[i * 4 + 3] = 255;
  }
  return out;
}
