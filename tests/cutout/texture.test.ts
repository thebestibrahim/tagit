import { describe, expect, it } from "vitest";
import { dye, materialField, TEXTURES } from "@/lib/cutout/texture";

const mean = (px: Uint8ClampedArray, c: number) => {
  let sum = 0;
  for (let i = c; i < px.length; i += 4) sum += px[i];
  return sum / (px.length / 4);
};

describe.each(TEXTURES)("%s", (texture) => {
  const field = materialField(texture, 200);

  it("has a texture, and the same one every time", () => {
    const avg = field.reduce((a, b) => a + b, 0) / field.length;
    const spread = Math.sqrt(field.reduce((a, b) => a + (b - avg) ** 2, 0) / field.length);
    expect(spread).toBeGreaterThan(0.08);
    expect(Math.abs(avg)).toBeLessThan(0.25);
    expect(materialField(texture, 200)).toEqual(field);
  });

  it("stays close to the colour that was picked, and solid", () => {
    for (const [color, want] of [["#ede4d3", [237, 228, 211]], ["#5a1a24", [90, 26, 36]], ["#1b1a1b", [27, 26, 27]]] as const) {
      const px = dye(field, 200, color);
      want.forEach((v, c) => expect(Math.abs(mean(px, c) - v)).toBeLessThan(24));
      expect(px[3]).toBe(255);
    }
  });
});
