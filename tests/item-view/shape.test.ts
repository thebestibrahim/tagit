import { describe, it, expect } from "vitest";
import { clearBackground } from "@/lib/item-view/cutout";
import { facing, matchGains, rowSpans, signedDistance, splitBody } from "@/lib/item-view/engine";

function photo(w: number, h: number, item: [number, number, number, number] | null) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const on = item && x >= item[0] && x < item[0] + item[2] && y >= item[1] && y < item[1] + item[3];
      px.set(on ? [120, 40, 40, 255] : [245, 244, 242, 255], (y * w + x) * 4);
    }
  return px;
}

describe("lifting the item off its background", () => {
  it("finds the item's bounds and clears what surrounds it", () => {
    const px = photo(60, 50, [10, 15, 30, 20]);
    expect(clearBackground(px, 60, 50, 42)).toEqual({ left: 10, top: 15, width: 30, height: 20 });
    expect(px[3]).toBe(0);
    expect(px[(25 * 60 + 20) * 4 + 3]).toBe(255);
  });

  it("reports when there is no item, or no plain background", () => {
    expect(clearBackground(photo(40, 40, null), 40, 40, 42)).toBeNull();
    const noisy = new Uint8ClampedArray(40 * 40 * 4).map((_, i) => (i % 4 === 3 ? 255 : ((i >> 2) % 2) * 255));
    expect(clearBackground(noisy, 40, 40, 10)).toBeNull();
  });
});

describe("soft shadows", () => {
  /** A square item with a shadow that fades out to its right. */
  const shadowed = (item: number[]) => {
    const [w, h] = [160, 60];
    const px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const on = x >= 20 && x < 60 && y >= 10 && y < 50;
        const shade = x >= 60 && y >= 10 && y < 50 ? Math.min(1, 0.55 + (x - 60) * 0.006) : 1;
        px.set(on ? item : [244 * shade, 243 * shade, 240 * shade, 255], (y * w + x) * 4);
      }
    return clearBackground(px, w, h, 42);
  };

  it("removes the shadow and keeps the item", () => {
    expect(shadowed([120, 40, 40, 255])).toEqual({ left: 20, top: 10, width: 40, height: 40 });
  });

  it("keeps a grey item, which has the shadow's hue but a hard edge", () => {
    expect(shadowed([70, 70, 69, 255])).toEqual({ left: 20, top: 10, width: 40, height: 40 });
  });
});

describe("the item's shape", () => {
  const n = 64;
  const shape = (...boxes: [number, number, number, number][]) => {
    const m = new Uint8Array(n * n);
    for (const [x0, y0, w, h] of boxes) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) m[y * n + x] = 1;
    return m;
  };

  it("keeps a clasp apart from the body it hangs off", () => {
    const { body, parts } = splitBody(shape([10, 10, 30, 40], [40, 28, 14, 2]), n, 4);
    expect(body[30 * n + 20]).toBe(1);
    expect(body[10 * n + 10]).toBe(1); // square corners stay with the body
    expect(parts[29 * n + 52]).toBe(1);
    expect(body[29 * n + 52]).toBe(0);
  });

  it("measures each row's centre and width, repeating past the ends", () => {
    const rows = rowSpans(shape([12, 20, 40, 20]), n, 40, 1);
    expect(rows[30][0]).toBeCloseTo(0);
    expect(rows[30][1]).toBeCloseTo(1);
    expect(rows[0]).toEqual(rows[20]);
  });
});

describe("matching the light between photos", () => {
  it("closes a small gap in brightness", () => {
    const [a, b] = matchGains([[0, 1, [100, 80, 60], [110, 88, 66]]], 2);
    const gap = Math.abs((100 * a[0]) / (110 * b[0]) - 1);
    expect(gap).toBeLessThan(0.05);
  });

  it("leaves different materials alone", () => {
    expect(matchGains([[0, 1, [180, 110, 30], [225, 220, 200]]], 2)).toEqual([[1, 1, 1], [1, 1, 1]]);
  });
});

describe("turning the item", () => {
  it("measures distance as negative inside and positive outside", () => {
    const n = 64;
    const inside = new Uint8Array(n * n);
    for (let y = 16; y < 48; y++) for (let x = 16; x < 48; x++) inside[y * n + x] = 1;
    const d = signedDistance(inside, n);
    expect(d[32 * n + 32]).toBeLessThan(-12);
    expect(d[32 * n + 4]).toBeCloseTo(11.5, 0);
  });

  it("names the side in view", () => {
    const q = Math.PI / 2;
    expect([facing(0, 0), facing(Math.PI, 0), facing(-q, 0), facing(q, 0), facing(0, q), facing(0, -q)]).toEqual([
      "front", "back", "left", "right", "top", "bottom",
    ]);
  });
});
