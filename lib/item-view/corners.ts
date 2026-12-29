/**
 * Lift a four-cornered piece (a painting, a print, one edge of a canvas) out of
 * a photo taken at an angle, on any background. We guess the four corners, the
 * brand corrects them if needed, and the area between them is straightened.
 */

export type Point = { x: number; y: number };
/** Top left, top right, bottom right, bottom left, as fractions of the photo. */
export type Corners = [Point, Point, Point, Point];

type Line = { nx: number; ny: number; d: number };

const SCAN_EDGE = 320;
const ANGLES = 180;

export function scanSize(w: number, h: number) {
  const s = Math.min(1, SCAN_EDGE / Math.max(w, h));
  return { width: Math.round(w * s), height: Math.round(h * s) };
}

/** Where the piece probably starts, if nothing better is found. */
export function defaultCorners(thin: boolean): Corners {
  const [l, r] = thin ? [0.42, 0.58] : [0.15, 0.85];
  return [{ x: l, y: 0.15 }, { x: r, y: 0.15 }, { x: r, y: 0.85 }, { x: l, y: 0.85 }];
}

/** Strength and direction of the sharpest colour change at every pixel. */
function edges(px: Uint8ClampedArray, w: number, h: number) {
  // A light blur first, so canvas weave and stone grain don't read as edges.
  const soft = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const at = Math.min(h - 1, Math.max(0, y + j)) * w + Math.min(w - 1, Math.max(0, x + i));
            sum += px[at * 4 + c] * (2 - Math.abs(i)) * (2 - Math.abs(j));
          }
        soft[(y * w + x) * 3 + c] = sum / 16;
      }
  const force = new Float32Array(w * h);
  const angle = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      for (let c = 0; c < 3; c++) {
        const p = (dx: number, dy: number) => soft[(i + dx + dy * w) * 3 + c];
        const gx = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1);
        const gy = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1);
        const f = Math.hypot(gx, gy);
        if (f > force[i]) {
          force[i] = f;
          angle[i] = Math.atan2(gy, gx);
        }
      }
    }
  return { force, angle };
}

/** The straightest long edges in the photo. */
function findLines(force: Float32Array, angle: Float32Array, w: number, h: number, cap: number, want: number): Line[] {
  const reach = Math.ceil(Math.hypot(w, h));
  const bins = new Float32Array(ANGLES * (2 * reach + 1));
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (force[i] < cap * 0.15) continue;
      const vote = Math.min(1, force[i] / cap);
      const mid = Math.round((angle[i] / Math.PI) * ANGLES);
      for (let k = -4; k <= 4; k++) {
        const a = (((mid + k) % ANGLES) + ANGLES) % ANGLES;
        const t = (a / ANGLES) * Math.PI;
        bins[a * (2 * reach + 1) + Math.round(x * Math.cos(t) + y * Math.sin(t)) + reach] += vote;
      }
    }
  const lines: Line[] = [];
  while (lines.length < want) {
    let best = 0;
    for (let i = 1; i < bins.length; i++) if (bins[i] > bins[best]) best = i;
    if (bins[best] < SCAN_EDGE * 0.06) break;
    const a = Math.floor(best / (2 * reach + 1));
    const d = (best % (2 * reach + 1)) - reach;
    const t = (a / ANGLES) * Math.PI;
    lines.push({ nx: Math.cos(t), ny: Math.sin(t), d });
    for (let da = -4; da <= 4; da++) {
      const wrapped = a + da < 0 || a + da >= ANGLES;
      const aa = (a + da + ANGLES) % ANGLES;
      for (let dd = -3; dd <= 3; dd++) {
        const at = (wrapped ? -d : d) + dd + reach;
        if (at >= 0 && at <= 2 * reach) bins[aa * (2 * reach + 1) + at] = 0;
      }
    }
  }
  return lines;
}

function cross(a: Line, b: Line): Point | null {
  const det = a.nx * b.ny - a.ny * b.nx;
  if (Math.abs(det) < 0.3) return null;
  return { x: (a.d * b.ny - b.d * a.ny) / det, y: (a.nx * b.d - b.nx * a.d) / det };
}

/** Put four corners in reading order, starting at the top left. */
export function orderCorners(points: Point[]): Corners {
  const cx = points.reduce((s, p) => s + p.x, 0) / 4;
  const cy = points.reduce((s, p) => s + p.y, 0) / 4;
  const round = [...points].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  const first = round.reduce((best, p, i) => (p.x + p.y < round[best].x + round[best].y ? i : best), 0);
  return [0, 1, 2, 3].map((i) => round[(first + i) % 4]) as Corners;
}

/** Convex and not folded over itself. */
export function isUsable(c: Point[]): boolean {
  const turns = c.map((p, i) => {
    const [q, r] = [c[(i + 1) % 4], c[(i + 2) % 4]];
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
  });
  return turns.every((t) => t > 1e-5) || turns.every((t) => t < -1e-5);
}

/**
 * Guess the piece's corners in RGBA pixels (sized by scanSize). `thin` looks for
 * a long narrow strip: one edge of the piece. Null when nothing convincing shows.
 */
export function findCorners(px: Uint8ClampedArray, w: number, h: number, thin = false): Corners | null {
  const { force, angle } = edges(px, w, h);
  const cap = Float32Array.from(force).sort()[Math.floor(force.length * 0.96)] || 1;
  const lines = findLines(force, angle, w, h, cap, 34);

  const [dirX, dirY] = [angle.map(Math.cos), angle.map(Math.sin)];

  /** Share of a side that lies on a real edge running the same way. */
  const support = (a: Point, b: Point, from = 0.03, to = 0.97) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const [nx, ny] = [-(b.y - a.y) / len, (b.x - a.x) / len];
    const n = Math.max(6, Math.round((len * (to - from)) / 2));
    let sum = 0;
    for (let k = 0; k < n; k++) {
      const t = from + ((to - from) * (k + 0.5)) / n;
      let hit = 0;
      for (let off = -2; off <= 2; off++) {
        const x = Math.round(a.x + (b.x - a.x) * t + nx * off);
        const y = Math.round(a.y + (b.y - a.y) * t + ny * off);
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
        const i = y * w + x;
        const along = Math.abs(dirX[i] * nx + dirY[i] * ny);
        if (along > 0.85) hit = Math.max(hit, Math.min(1, force[i] / cap) * (1 - 0.12 * Math.abs(off)));
      }
      sum += hit;
    }
    return sum / n;
  };

  // Every side must be there: one weak side sinks the guess. An edge that runs on
  // past the corners is more likely a floor tile or a table than the piece.
  const rate = (q: Point[]) => {
    const held: number[] = [];
    for (let k = 0; k < 4; k++) {
      held.push(support(q[k], q[(k + 1) % 4]));
      if (held[k] < 0.15) return 0;
    }
    const past = q.map((p, k) => support(p, q[(k + 1) % 4], -0.15, -0.04) + support(p, q[(k + 1) % 4], 1.04, 1.15));
    const sum = (v: number[]) => v.reduce((s, x) => s + x, 0);
    return 0.5 * Math.min(...held) + 0.125 * sum(held) - 0.03 * sum(past);
  };

  // Opposite sides of the piece are roughly parallel, so pair lines up first.
  const pairs: [Line, Line][] = [];
  for (let i = 0; i < lines.length; i++)
    for (let j = i + 1; j < lines.length; j++)
      if (Math.abs(lines[i].nx * lines[j].nx + lines[i].ny * lines[j].ny) > 0.93) pairs.push([lines[i], lines[j]]);

  const found: { q: Point[]; score: number }[] = [];
  const slack = 3;
  // The short ends of a strip are too short to show up as lines, so try cuts
  // straight across it all the way down.
  const candidates = function* (): Generator<[Line, Line, Line, Line]> {
    if (!thin) {
      for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) yield [...pairs[i], ...pairs[j]];
      return;
    }
    for (const [a, b] of pairs) {
      const reach = Math.ceil(Math.hypot(w, h));
      const [nx, ny] = [-a.ny, a.nx];
      const cuts: { cut: Line; held: number }[] = [];
      for (let d = -reach; d <= reach; d += 2) {
        const cut = { nx, ny, d };
        const [p, q] = [cross(a, cut), cross(b, cut)];
        if (!p || !q || Math.min(p.x, p.y, q.x, q.y) < 0 || Math.max(p.x, q.x) > w || Math.max(p.y, q.y) > h) continue;
        const wide = Math.hypot(p.x - q.x, p.y - q.y);
        if (wide < 5 || wide > reach / 5) continue;
        const held = support(p, q);
        if (held > 0.3) cuts.push({ cut, held });
      }
      // On a grainy floor nearly every cut finds something. The real ends are among the best.
      const ends = cuts.sort((p, q) => q.held - p.held).slice(0, 14);
      for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) yield [a, b, ends[i].cut, ends[j].cut];
    }
  };
  for (const [a, b, c, d] of candidates()) {
      const quad = [cross(a, c), cross(a, d), cross(b, d), cross(b, c)];
      if (quad.some((p) => !p || p.x < -slack || p.y < -slack || p.x > w + slack || p.y > h + slack)) continue;
      const q = quad as Point[];
      if (!isUsable(q)) continue;
      const side = q.map((p, k) => Math.hypot(q[(k + 1) % 4].x - p.x, q[(k + 1) % 4].y - p.y));
      const [u, v] = [(side[0] + side[2]) / 2, (side[1] + side[3]) / 2];
      const [long, short] = [Math.max(u, v), Math.min(u, v)];
      if (thin ? long / short < 5 || long < 0.3 * Math.max(w, h) || short < 5 : long / short > 5 || short < 0.2 * Math.min(w, h)) continue;
      const score = rate(q);
      if (score > 0.25) found.push({ q: orderCorners(q), score });
    }
  if (found.length === 0) return null;
  // The lines are only good to a degree or so: settle the likeliest guesses onto
  // the edges before comparing them.
  const distinct: typeof found = [];
  for (const f of found.sort((a, b) => b.score - a.score)) {
    if (distinct.length === 40) break;
    const near = (g: { q: Point[] }) => f.q.every((p, i) => Math.hypot(p.x - g.q[i].x, p.y - g.q[i].y) < 6);
    if (!distinct.some(near)) distinct.push(f);
  }
  const settled = distinct.map(({ q, score }) => {
    for (let step = 2; step >= 0.25; step /= 2)
      for (let k = 0; k < 4; k++)
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const next = q.map((p, i) => (i === k ? { x: p.x + dx * step, y: p.y + dy * step } : p));
          const s = rate(next);
          if (s > score) [q, score] = [next, s];
        }
    return { q, score };
  });
  settled.sort((a, b) => b.score - a.score);
  // A stretcher or a mount draws a second, inner rectangle, often the crisper of
  // the two. If a decent guess surrounds the best one on every side, it's the piece.
  const inside = (p: Point, q: Point[], gap: number) =>
    q.every((a, i) => {
      const b = q[(i + 1) % 4];
      return ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y) > gap;
    });
  const margin = 0.02 * Math.max(w, h);
  const outer = thin ? undefined : settled.find((f) => f.score > settled[0].score * 0.75 && settled[0].q.every((p) => inside(p, f.q, margin)));
  let best = (outer ?? settled[0]).q;
  // A hair inside the edge, so no sliver of the background comes along.
  const mid = { x: best.reduce((s, p) => s + p.x, 0) / 4, y: best.reduce((s, p) => s + p.y, 0) / 4 };
  best = best.map((p) => ({ x: p.x + (mid.x - p.x) * 0.012, y: p.y + (mid.y - p.y) * 0.012 }));
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return best.map((p) => ({ x: clamp(p.x / w), y: clamp(p.y / h) })) as Corners;
}

/** The transform from a unit square to four points, as [a..h] with i = 1. */
export function squareTo(c: Point[]): number[] {
  const [p0, p1, p2, p3] = c;
  const [sx, sy] = [p0.x - p1.x + p2.x - p3.x, p0.y - p1.y + p2.y - p3.y];
  const [dx1, dx2, dy1, dy2] = [p1.x - p2.x, p3.x - p2.x, p1.y - p2.y, p3.y - p2.y];
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  return [p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x, p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y, g, h];
}

/**
 * The piece's true width over height, undoing the angle it was shot at. Assumes
 * a phone's main camera (about 26mm), which is what makes this solvable at all.
 */
export function trueRatio(corners: Corners, w: number, h: number): number {
  const lens = 0.72 * Math.max(w, h);
  const m = squareTo(corners.map((p) => ({ x: (p.x - 0.5) * w, y: (p.y - 0.5) * h })));
  return Math.hypot(m[0] / lens, m[3] / lens, m[6]) / Math.hypot(m[1] / lens, m[4] / lens, m[7]);
}

/** The straightened area between the corners, as RGBA pixels. */
export function straighten(src: Uint8ClampedArray, w: number, h: number, corners: Corners, maxEdge: number) {
  const pts = corners.map((p) => ({ x: p.x * w, y: p.y * h }));
  const len = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const ratio = trueRatio(corners, w, h);
  let height = Math.max(len(pts[0], pts[3]), len(pts[1], pts[2]), Math.max(len(pts[0], pts[1]), len(pts[3], pts[2])) / ratio);
  height *= Math.min(1, maxEdge / Math.max(height, height * ratio));
  const [W, H] = [Math.max(2, Math.round(height * ratio)), Math.max(2, Math.round(height))];
  const m = squareTo(pts);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const k = m[6] * u + m[7] * v + 1;
      const sx = Math.min(w - 1.001, Math.max(0, (m[0] * u + m[1] * v + m[2]) / k - 0.5));
      const sy = Math.min(h - 1.001, Math.max(0, (m[3] * u + m[4] * v + m[5]) / k - 0.5));
      const [x0, y0] = [sx | 0, sy | 0];
      const [fx, fy] = [sx - x0, sy - y0];
      const i = (y0 * w + x0) * 4;
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++)
        out[o + c] =
          (src[i + c] * (1 - fx) + src[i + 4 + c] * fx) * (1 - fy) +
          (src[i + w * 4 + c] * (1 - fx) + src[i + w * 4 + 4 + c] * fx) * fy;
      out[o + 3] = 255;
    }
  }
  return { data: out, width: W, height: H };
}
