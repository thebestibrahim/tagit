import { describe, it, expect } from "vitest";
import { findCorners, isUsable, orderCorners, squareTo, straighten, trueRatio, type Corners, type Point } from "@/lib/item-view/corners";
import { block, proportions } from "@/lib/item-view/flat";
import { photoKind } from "@/lib/photo";

/** A grainy floor with a piece on it, drawn as a filled quad. */
function scene(w: number, h: number, quads: [Point[], number[]][]) {
  const px = new Uint8ClampedArray(w * h * 4);
  let seed = 7;
  const grain = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 30;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let colour = [190, 175, 150];
      for (const [q, c] of quads)
        if (q.every((a, i) => (q[(i + 1) % 4].x - a.x) * (y - a.y) - (q[(i + 1) % 4].y - a.y) * (x - a.x) > 0)) colour = c;
      const g = grain();
      px.set([colour[0] + g, colour[1] + g, colour[2] + g, 255], (y * w + x) * 4);
    }
  return px;
}
const worst = (found: Corners | null, truth: Point[], w: number, h: number) =>
  Math.max(...truth.map((p, i) => Math.hypot(found![i].x * w - p.x, found![i].y * h - p.y)));

describe("finding the corners of a flat piece", () => {
  const [w, h] = [240, 320];
  const piece = [{ x: 40, y: 60 }, { x: 205, y: 48 }, { x: 222, y: 250 }, { x: 28, y: 262 }];

  it("finds a piece shot at an angle on a grainy floor", () => {
    expect(worst(findCorners(scene(w, h, [[piece, [40, 60, 160]]]), w, h), piece, w, h)).toBeLessThan(5);
  });

  it("takes the whole back, not the opening inside its frame", () => {
    const opening = [{ x: 62, y: 82 }, { x: 184, y: 74 }, { x: 196, y: 228 }, { x: 54, y: 238 }];
    expect(worst(findCorners(scene(w, h, [[piece, [235, 235, 235]], [opening, [70, 60, 50]]]), w, h), piece, w, h)).toBeLessThan(6);
  });

  it("finds a narrow edge", () => {
    const strip = [{ x: 132, y: 12 }, { x: 144, y: 13 }, { x: 118, y: 260 }, { x: 101, y: 258 }];
    expect(worst(findCorners(scene(w, h, [[strip, [240, 240, 240]]]), w, h, true), strip, w, h)).toBeLessThan(6);
  });

  it("says so when there is nothing to find", () => {
    expect(findCorners(scene(w, h, []), w, h)).toBeNull();
  });

  it("orders corners from the top left and spots a folded shape", () => {
    expect(orderCorners([piece[2], piece[0], piece[3], piece[1]])).toEqual(piece);
    expect(isUsable(piece)).toBe(true);
    expect(isUsable([piece[0], piece[2], piece[1], piece[3]])).toBe(false);
  });
});

describe("straightening", () => {
  it("maps the square's corners onto the piece's", () => {
    const c = [{ x: 3, y: 5 }, { x: 90, y: 11 }, { x: 80, y: 70 }, { x: 8, y: 60 }];
    const m = squareTo(c);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
      const k = m[6] * u + m[7] * v + 1;
      expect((m[0] * u + m[1] * v + m[2]) / k).toBeCloseTo(c[i].x);
      expect((m[3] * u + m[4] * v + m[5]) / k).toBeCloseTo(c[i].y);
    });
  });

  it("recovers the real proportions from a tilted photo", () => {
    // A 3 by 2 piece leaning back 35 degrees, through a phone's lens.
    const [w, h] = [3000, 4000];
    const [s, c] = [Math.sin(0.61), Math.cos(0.61)];
    const corners = [[-1.5, -1], [1.5, -1], [1.5, 1], [-1.5, 1]].map(([x, y]) => {
      const z = 6 - y * s;
      return { x: 0.5 + (0.72 * h * x) / z / w, y: 0.5 + (0.72 * h * y * c) / z / h };
    }) as Corners;
    expect(trueRatio(corners, w, h)).toBeCloseTo(1.5, 2);
  });

  it("keeps only what is inside the corners", () => {
    const q = [{ x: 20, y: 20 }, { x: 80, y: 20 }, { x: 80, y: 60 }, { x: 20, y: 60 }];
    const px = scene(100, 100, [[q, [20, 40, 200]]]);
    const out = straighten(px, 100, 100, q.map((p) => ({ x: p.x / 100 + 0.01, y: p.y / 100 + 0.01 })).map((p, i) => ({ x: p.x - (i % 3 ? 0.03 : 0), y: p.y - (i > 1 ? 0.03 : 0) })) as Corners, 2000);
    for (let i = 0; i < out.data.length; i += 4) expect(out.data[i]).toBeLessThan(60);
  });
});

describe("the flat piece's block", () => {
  it("uses measurements first, then the photos, then a thin default", () => {
    expect(proportions({ width: 60, height: 30, depth: 3 }, 1, 0.5)).toEqual([1, 0.5, 0.05]);
    expect(proportions({}, 0.5, 0.08)).toEqual([0.5, 1, 0.08]);
    expect(proportions({ depth: 2, width: 40 }, 2, null)[2]).toBeCloseTo(0.05);
    expect(proportions({}, 1, null)[2]).toBe(0.02);
  });

  it("is a closed shape of the right size, facing outwards", () => {
    const { points, order } = block(1, 0.6, 0.05);
    const at = (i: number) => Array.from(points.slice(i * 6, i * 6 + 3));
    [1, 0.6, 0.05].forEach((size, axis) => {
      const all = Array.from({ length: points.length / 6 }, (_, i) => points[i * 6 + axis]);
      expect(Math.max(...all) - Math.min(...all)).toBeCloseTo(size);
    });
    let volume = 0;
    for (let i = 0; i < order.length; i += 3) {
      const [a, b, c] = [at(order[i]), at(order[i + 1]), at(order[i + 2])];
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    expect(volume).toBeGreaterThan(0.029);
    expect(volume).toBeLessThan(0.03);
  });
});

describe("what a picked file really is", () => {
  const box = (brand: string) => new Uint8Array([0, 0, 0, 24, ...Buffer.from(`ftyp${brand}`)]);
  it.each(["heic", "heix", "mif1"])("knows HEIC by its bytes (%s)", (brand) => expect(photoKind(box(brand))).toBe("heic"));
  it("isn't fooled by other files", () => {
    expect(photoKind(box("mp42"))).toBeNull();
    expect(photoKind(new Uint8Array(Buffer.from("<svg xmlns=")))).toBeNull();
    expect(photoKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
  });
});
