import { describe, it, expect } from "vitest";
import { parseView3DInput, publicViewPhotos, readView3D, REQUIRED_SIDES, VIEW_SIDES } from "@/lib/item-view/sides";

const BRAND = "11111111-1111-1111-1111-111111111111";
const url = (name: string, brand = BRAND) =>
  `https://test.supabase.co/storage/v1/object/public/product-images/${brand}/${name}.webp`;
const photos = () => Object.fromEntries(REQUIRED_SIDES.map((s) => [s, url(s)])) as Record<string, string>;

describe("3D view: saving", () => {
  it("needs five photos and takes at most six", () => {
    expect(REQUIRED_SIDES).toEqual(["front", "back", "left", "top", "bottom"]);
    expect(VIEW_SIDES).toEqual([...REQUIRED_SIDES, "right"]);
  });

  it("accepts five photos and drops unknown keys", () => {
    const r = parseView3DInput({ enabled: true, photos: { ...photos(), inside: url("inside") } }, BRAND);
    expect(r).toEqual({ ok: true, value: { enabled: true, photos: photos() } });
  });

  it("keeps the optional right side", () => {
    const six = { ...photos(), right: url("right") };
    expect(parseView3DInput({ enabled: true, photos: six }, BRAND)).toEqual({ ok: true, value: { enabled: true, photos: six } });
    expect(publicViewPhotos({ enabled: true, photos: six }, BRAND)).toEqual(six);
  });

  it("does not let the right side stand in for a required one", () => {
    const p: Record<string, string> = { ...photos(), right: url("right") };
    delete p.left;
    expect(parseView3DInput({ enabled: true, photos: p }, BRAND).ok).toBe(false);
  });

  it.each(REQUIRED_SIDES)("refuses to turn on without the %s photo", (side) => {
    const p = photos();
    delete p[side];
    expect(parseView3DInput({ enabled: true, photos: p }, BRAND).ok).toBe(false);
  });

  it("can be off with some photos, all of them, or none", () => {
    expect(parseView3DInput({ enabled: false, photos: { front: url("a") } }, BRAND).ok).toBe(true);
    expect(parseView3DInput({ enabled: false, photos: photos() }, BRAND).ok).toBe(true);
    expect(parseView3DInput(null, BRAND)).toEqual({ ok: true, value: null });
  });

  it.each([
    ["another site", "https://evil.example/a.webp"],
    ["another brand's folder", url("a", "22222222-2222-2222-2222-222222222222")],
    ["a path that climbs out", url("../other/a")],
    ["a script", "javascript:alert(1)"],
    ["not text", 42],
  ])("refuses a photo from %s", (_, bad) => {
    expect(parseView3DInput({ enabled: true, photos: { ...photos(), top: bad } }, BRAND).ok).toBe(false);
  });

  it.each([["text"], [7], [[]]])("refuses a malformed value", (bad) => {
    expect(parseView3DInput(bad, BRAND).ok).toBe(false);
  });
});

describe("3D view: what buyers get", () => {
  it("shows a complete view that is on", () => {
    expect(publicViewPhotos({ enabled: true, photos: photos() }, BRAND)).toEqual(photos());
  });

  it("shows nothing when off, incomplete, foreign or absent", () => {
    expect(publicViewPhotos({ enabled: false, photos: photos() }, BRAND)).toBeNull();
    expect(publicViewPhotos({ enabled: true, photos: { front: url("a") } }, BRAND)).toBeNull();
    expect(publicViewPhotos({ enabled: true, photos: photos() }, "someone-else")).toBeNull();
    expect(publicViewPhotos(undefined, BRAND)).toBeNull();
  });

  it("keeps the photos while it is off", () => {
    expect(readView3D({ enabled: false, photos: photos() }, BRAND)?.photos).toEqual(photos());
  });
});
