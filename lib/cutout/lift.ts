/**
 * Lift the item out of a photo, in the browser. Our server says where the item
 * is, from a small copy; the full-size photo never leaves until it's saved.
 */

import { cleanEdges, cutSides, dropSpecks, firmEdges, framing, itemBox, type Box, type Sides } from "./pixels";
import { MODEL_EDGE } from "./shared";
import { clearBackground } from "./plain";
import { dye, materialField, type Texture } from "./texture";
import { context2d, encodePhoto, makeCanvas, openPhoto } from "@/lib/photo";

/** A photo and what to keep of it: `mask` is the photo's size, solid where the item is. */
export type Lifted = { photo: HTMLCanvasElement; mask: HTMLCanvasElement };

/** The photo opened, but its background couldn't be removed. The message is for the brand. */
export class CutoutError extends Error {}

const MAX_EDGE = 2000;

/** What goes behind an item: a colour, flat or as a material. */
export type Backdrop = { color: string; texture: Texture | null };

export const COLORS = [
  { name: "White", color: "#FFFFFF" },
  { name: "Ivory", color: "#EDE4D3" },
  { name: "Champagne", color: "#CDB48C" },
  { name: "Taupe", color: "#8F8071" },
  { name: "Clay", color: "#9A5A40" },
  { name: "Burgundy", color: "#5A1A24" },
  { name: "Forest", color: "#1E3A2F" },
  { name: "Midnight", color: "#1C2740" },
  { name: "Black", color: "#1B1A1B" },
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

const fields = new Map<string, Float32Array>();
let dyed: { key: string; canvas: HTMLCanvasElement } | null = null;

/** A square of material in a colour. The last one is kept, for the next photo of a set. */
export function material(texture: Texture, color: string, size: number): HTMLCanvasElement {
  const key = `${texture} ${color} ${size}`;
  if (dyed?.key === key) return dyed.canvas;
  const cloth = `${texture} ${size}`;
  const field = fields.get(cloth) ?? materialField(texture, size);
  fields.set(cloth, field);
  const canvas = makeCanvas(size, size);
  context2d(canvas).putImageData(new ImageData(dye(field, size, color), size, size), 0, 0);
  // Little samples come in threes and would push the real one out.
  if (size >= 1000) dyed = { key, canvas };
  return canvas;
}

/** The item on its new background with a soft shadow, framed for a product photo. Null when nothing is left of it. */
export function stage(lifted: Lifted, { color, texture }: Backdrop): HTMLCanvasElement | null {
  const found = item(lifted);
  if (!found) return null;
  const { canvas, box, cut } = found;
  const frame = framing(box, cut, canvas.width, canvas.height);
  const scale = Math.min(1, MAX_EDGE / Math.max(frame.width, frame.height));
  const out = makeCanvas(frame.width * scale, frame.height * scale);
  const ctx = context2d(out);
  ctx.imageSmoothingQuality = "high";
  if (texture) {
    const edge = Math.max(out.width, out.height);
    ctx.drawImage(material(texture, color, edge > 1100 ? MAX_EDGE : 1000), (out.width - edge) / 2, (out.height - edge) / 2, edge, edge);
  } else {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, out.width, out.height);
  }
  const size = Math.max(box.width, box.height) * scale;
  // On a material the item rests close to it: a wide shadow, then a tight one.
  const shadows = texture ? [[0.4, 0.075, 0.03], [0.34, 0.016, 0.006]] : [[0.28, 0.045, 0.014]];
  for (const [strength, blur, drop] of shadows) {
    ctx.shadowColor = `rgba(20,14,8,${strength})`;
    ctx.shadowBlur = size * blur;
    ctx.shadowOffsetY = size * drop;
    ctx.drawImage(canvas, -frame.left * scale, -frame.top * scale, canvas.width * scale, canvas.height * scale);
  }
  return out;
}

export async function onBackdrop(lifted: Lifted, backdrop: Backdrop): Promise<Blob | null> {
  const out = stage(lifted, backdrop);
  return out && encodePhoto(out, "image/jpeg");
}
