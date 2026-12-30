/**
 * Lift the item out of a photo, in the browser. Our server says where the item
 * is, from a small copy; the full-size photo never leaves until it's saved.
 */

import { cleanEdges, cutSides, dropSpecks, firmEdges, framing, itemBox, type Box, type Sides } from "./pixels";
import { MODEL_EDGE } from "./shared";
import { clearBackground } from "./plain";
import { context2d, encodePhoto, makeCanvas, openPhoto } from "@/lib/photo";

/** A photo and what to keep of it: `mask` is the photo's size, solid where the item is. */
export type Lifted = { photo: HTMLCanvasElement; mask: HTMLCanvasElement };

/** The photo opened, but its background couldn't be removed. The message is for the brand. */
export class CutoutError extends Error {}

const MAX_EDGE = 2000;
export const BACKDROPS = [
  { name: "White", color: "#FFFFFF" },
  { name: "Ivory", color: "#F5F2EC" },
  { name: "Stone", color: "#D8D2C6" },
  { name: "Black", color: "#141416" },
] as const;

/** Wake the server's model ahead of the first photo. */
export const warmUp = () => void fetch("/api/company/cutout").catch(() => {});

/** Ask the server which pixels of one part of the photo are the item. */
async function ask(photo: HTMLCanvasElement, part: Box): Promise<HTMLCanvasElement> {
  const small = makeCanvas(MODEL_EDGE, MODEL_EDGE);
  const ctx = context2d(small);
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, MODEL_EDGE, MODEL_EDGE);
  ctx.drawImage(photo, part.left, part.top, part.width, part.height, 0, 0, MODEL_EDGE, MODEL_EDGE);
  const body = await encodePhoto(small, "image/jpeg");
  let res = await fetch("/api/company/cutout", { method: "POST", body });
  // A server starting up can drop the first photo. Being told no is different.
  if (res.status >= 500) res = await fetch("/api/company/cutout", { method: "POST", body });
  if (!res.ok) throw new Error("The cutout service didn't answer.");
  const grey = await createImageBitmap(await res.blob());

  const out = makeCanvas(photo.width, photo.height);
  const at = context2d(out);
  at.imageSmoothingQuality = "high";
  at.drawImage(grey, part.left, part.top, part.width, part.height);
  grey.close();
  return out;
}

/** The mask the server found, as alpha values. */
async function find(photo: HTMLCanvasElement): Promise<Uint8ClampedArray | null> {
  const { width: w, height: h } = photo;
  const read = (canvas: HTMLCanvasElement) => {
    const px = context2d(canvas).getImageData(0, 0, w, h).data;
    const alpha = new Uint8ClampedArray(w * h);
    for (let i = 0; i < alpha.length; i++) alpha[i] = px[i * 4];
    firmEdges(alpha);
    dropSpecks(alpha, w, h);
    return alpha;
  };
  const whole = read(await ask(photo, { left: 0, top: 0, width: w, height: h }));
  const box = itemBox(whole, w, h);
  if (!box || Math.max(box.width / w, box.height / h) > 0.6) return box && whole;

  // A small item gets a second, closer look, for the fine parts.
  const room = Math.max(box.width, box.height) * 0.15;
  const [left, top] = [Math.max(0, Math.floor(box.left - room)), Math.max(0, Math.floor(box.top - room))];
  const part = {
    left,
    top,
    width: Math.min(w, Math.ceil(box.left + box.width + room)) - left,
    height: Math.min(h, Math.ceil(box.top + box.height + room)) - top,
  };
  const closer = await ask(photo, part).then(read, () => whole);
  const seen = itemBox(closer, w, h);
  // If the closer look lost most of the item, trust the first one.
  return seen && seen.width * seen.height > box.width * box.height * 0.6 ? closer : whole;
}

/** The item in a photo, or null if there isn't one to be found. */
export async function liftItem(file: Blob): Promise<Lifted | null> {
  const photo = await openPhoto(file, MAX_EDGE);
  const { width: w, height: h } = photo;
  const ctx = context2d(photo);
  const image = ctx.getImageData(0, 0, w, h);

  let alpha: Uint8ClampedArray | null = null;
  const cutAlready = image.data[3] < 20 && image.data[(w - 1) * 4 + 3] < 20;
  if (cutAlready) {
    alpha = new Uint8ClampedArray(w * h);
    for (let i = 0; i < alpha.length; i++) alpha[i] = image.data[i * 4 + 3];
  } else {
    try {
      alpha = await find(photo);
    } catch {
      // No answer from the server. A plain background can still be cleared here.
      const copy = new Uint8ClampedArray(image.data);
      if (!clearBackground(copy, w, h)) throw new CutoutError("The background couldn't be removed just now. Try again in a minute.");
      alpha = new Uint8ClampedArray(w * h);
      for (let i = 0; i < alpha.length; i++) alpha[i] = copy[i * 4 + 3];
    }
  }
  if (!alpha || !itemBox(alpha, w, h)) return null;

  const mask = makeCanvas(w, h);
  const pixels = new ImageData(w, h);
  for (let i = 0; i < alpha.length; i++) pixels.data[i * 4 + 3] = alpha[i];
  context2d(mask).putImageData(pixels, 0, 0);
  return { photo, mask };
}

/** Just the item, see-through around it, at the photo's size, and where it is. */
function item({ photo, mask }: Lifted): { canvas: HTMLCanvasElement; box: Box; cut: Sides } | null {
  const { width: w, height: h } = photo;
  const keep = context2d(mask).getImageData(0, 0, w, h).data;
  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = keep[i * 4 + 3];
  const box = itemBox(alpha, w, h);
  if (!box) return null;
  const image = context2d(photo).getImageData(0, 0, w, h);
  cleanEdges(image.data, alpha, w, h, Math.max(3, Math.round(Math.max(w, h) / 220)));
  for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = Math.min(alpha[i], image.data[i * 4 + 3]);
  const canvas = makeCanvas(w, h);
  context2d(canvas).putImageData(image, 0, 0);
  return { canvas, box, cut: cutSides(alpha, box, w, h) };
}

/** The item alone, cropped close, for the 3D view. Null when nothing is left of it. */
export async function itemOnly(lifted: Lifted): Promise<Blob | null> {
  const found = item(lifted);
  if (!found) return null;
  const { canvas, box } = found;
  const out = makeCanvas(box.width, box.height);
  context2d(out).drawImage(canvas, -box.left, -box.top);
  return encodePhoto(out, "image/webp");
}

/** The item on a plain colour with a faint shadow, framed for a product photo. */
export async function onBackdrop(lifted: Lifted, color: string): Promise<Blob | null> {
  const found = item(lifted);
  if (!found) return null;
  const { canvas, box, cut } = found;
  const frame = framing(box, cut, canvas.width, canvas.height);
  const scale = Math.min(1, 2000 / Math.max(frame.width, frame.height));
  const out = makeCanvas(frame.width * scale, frame.height * scale);
  const ctx = context2d(out);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingQuality = "high";
  const size = Math.max(box.width, box.height) * scale;
  ctx.shadowColor = "rgba(20,16,10,0.28)";
  ctx.shadowBlur = size * 0.045;
  ctx.shadowOffsetY = size * 0.014;
  ctx.drawImage(canvas, -frame.left * scale, -frame.top * scale, canvas.width * scale, canvas.height * scale);
  return encodePhoto(out, "image/jpeg");
}
