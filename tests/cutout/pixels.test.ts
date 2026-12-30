import { describe, expect, it } from "vitest";
import { cleanEdges, cutSides, dropSpecks, firmEdges, framing, itemBox } from "@/lib/cutout/pixels";

const mask = (w: number, h: number, box: [number, number, number, number]) => {
  const alpha = new Uint8ClampedArray(w * h);
  for (let y = box[1]; y < box[1] + box[3]; y++) for (let x = box[0]; x < box[0] + box[2]; x++) alpha[y * w + x] = 255;
  return alpha;
};

describe("finding where the item is", () => {
  it("gives its bounds and ignores a stray speck", () => {
    const alpha = mask(80, 60, [20, 10, 30, 40]);
    alpha[2 * 80 + 75] = 255;
    expect(itemBox(alpha, 80, 60)).toEqual({ left: 20, top: 10, width: 30, height: 40 });
  });

  it("says when there's nothing there", () => {
    expect(itemBox(new Uint8ClampedArray(80 * 60), 80, 60)).toBeNull();
  });
});

describe("loose bits", () => {
  it("clears a speck but keeps the second of a pair", () => {
    const alpha = mask(100, 60, [5, 10, 40, 40]);
    const second = mask(100, 60, [55, 20, 20, 20]);
    second.forEach((v, i) => v && (alpha[i] = v));
    alpha[5 * 100 + 90] = 255;
    dropSpecks(alpha, 100, 60);
    expect(alpha[5 * 100 + 90]).toBe(0);
    expect(alpha.filter((v) => v === 255)).toHaveLength(40 * 40 + 20 * 20);
  });
});

describe("edges", () => {
  it("firms a soft edge without moving its middle", () => {
    const alpha = new Uint8ClampedArray([0, 30, 128, 225, 255]);
    firmEdges(alpha);
    expect([...alpha]).toEqual([0, 0, 128, 255, 255]);
  });

  it("swaps the old background's tint for the item's own colour, and leaves the item alone", () => {
    const [w, h] = [20, 5];
    const photo = new Uint8ClampedArray(w * h * 4);
    const alpha = new Uint8ClampedArray(w * h);
    for (let i = 0; i < w * h; i++) {
      const x = i % w;
      photo.set(x < 10 ? [200, 0, 0, 255] : x === 10 ? [100, 128, 0, 255] : [0, 255, 0, 255], i * 4);
      alpha[i] = x < 10 ? 255 : x === 10 ? 128 : 0;
    }
    cleanEdges(photo, alpha, w, h, 3);
    const at = (x: number) => [...photo.slice((2 * w + x) * 4, (2 * w + x) * 4 + 3)];
    expect(at(10)).toEqual([200, 0, 0]);
    expect(at(5)).toEqual([200, 0, 0]);
    expect(at(15)).toEqual([0, 255, 0]);
  });
});

describe("framing an item on a new background", () => {
  const none = { left: false, right: false, top: false, bottom: false };

  it("centres it in a square with air around it", () => {
    const f = framing({ left: 100, top: 300, width: 400, height: 200 }, none, 1000, 1000);
    expect(f).toEqual({ left: 50, top: 150, width: 500, height: 500 });
  });

  it("leaves a tall item inside the part a scan page shows", () => {
    const f = framing({ left: 400, top: 100, width: 100, height: 620 }, none, 1000, 1000);
    expect(f.width).toBe(f.height);
    expect(620 / f.height).toBeCloseTo(0.62);
  });

  it("keeps a side the photo cut off at the edge of the frame", () => {
    expect(framing({ left: 0, top: 200, width: 600, height: 300 }, { ...none, left: true }, 1000, 800).left).toBe(0);
    const right = framing({ left: 400, top: 200, width: 600, height: 300 }, { ...none, right: true }, 1000, 800);
    expect(right.left + right.width).toBe(1000);
  });

  it("never stretches past a photo the item fills from side to side", () => {
    const f = framing({ left: 0, top: 200, width: 1000, height: 300 }, { ...none, left: true, right: true }, 1000, 800);
    expect(f).toMatchObject({ left: 0, width: 1000 });
  });

  it("tells an item that runs off the photo from one whose corner just touches", () => {
    const box = { left: 0, top: 10, width: 50, height: 50 };
    expect(cutSides(mask(100, 80, [0, 10, 50, 50]), box, 100, 80)).toEqual({ ...none, left: true });
    const corner = mask(100, 80, [5, 10, 45, 50]);
    for (let y = 10; y < 14; y++) corner.fill(255, y * 100, y * 100 + 5);
    expect(cutSides(corner, box, 100, 80)).toEqual(none);
  });
});
