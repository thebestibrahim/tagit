/**
 * Photos as brands really have them: iPhone HEIC files, and photos too big for
 * our upload route. Both are turned into something every browser can show, on
 * the brand's own device, before anything is uploaded.
 */

/** Files a photo picker offers. HEIC is named because some browsers don't count it as an image. */
export const PHOTO_ACCEPT = "image/*,.heic,.heif";
export const LOGO_ACCEPT = "image/png,image/jpeg,image/webp,.heic,.heif";
/** The upload route sits behind a 4.5 MB request limit. */
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const LOGO_LIMITS = { maxEdge: 1600, maxBytes: 2 * 1024 * 1024 };

export function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function context2d(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser can't edit photos.");
  return ctx;
}

/** What a file really is, from its first bytes. Phones and browsers often mislabel HEIC. */
export function photoKind(head: Uint8Array): "jpeg" | "png" | "webp" | "heic" | null {
  const text = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpeg";
  if (head[0] === 0x89 && text(1, 4) === "PNG") return "png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "webp";
  if (text(4, 8) === "ftyp" && ["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"].includes(text(8, 12))) return "heic";
  return null;
}

const kindOf = async (file: Blob) => photoKind(new Uint8Array(await file.slice(0, 16).arrayBuffer()));

/** Whether a picked file could be a photo. Some systems give HEIC files no type at all. */
export function mayBePhoto(file: File) {
  return file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name);
}

async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    // Safari reads HEIC by itself.
    return await createImageBitmap(file);
  } catch (error) {
    if ((await kindOf(file)) !== "heic") throw error;
    // Everyone else needs the decoder. It is big, so it's fetched only now.
    const { heicTo } = await import("heic-to/csp");
    return heicTo({ blob: file, type: "bitmap" });
  }
}

/** A photo as pixels, no larger than `maxEdge` on its long side. */
export async function openPhoto(file: Blob, maxEdge: number): Promise<HTMLCanvasElement> {
  const bitmap = await decode(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = makeCanvas(bitmap.width * scale, bitmap.height * scale);
  const ctx = context2d(canvas);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** Encode, shrinking until it fits. A browser that can't write WebP gives a much bigger PNG. */
export async function encodePhoto(canvas: HTMLCanvasElement, type: "image/webp" | "image/jpeg", maxBytes = MAX_PHOTO_BYTES): Promise<Blob> {
  let sized = canvas;
  for (;;) {
    const blob = await new Promise<Blob | null>((resolve) => sized.toBlob(resolve, type, 0.9));
    if (!blob) throw new Error("This browser can't save photos.");
    if (blob.size <= maxBytes) return blob;
    const smaller = makeCanvas(sized.width * 0.8, sized.height * 0.8);
    context2d(smaller).drawImage(sized, 0, 0, smaller.width, smaller.height);
    sized = smaller;
  }
}

/** A file ready to upload. One that already is comes back untouched. */
export async function preparePhoto(file: File, { maxEdge = 2400, maxBytes = MAX_PHOTO_BYTES } = {}): Promise<File> {
  const kind = await kindOf(file);
  // Anything unknown goes through as it is: the server decides, and says why.
  if (!kind || (kind !== "heic" && file.size <= maxBytes)) return file;
  const seeThrough = kind === "png" || kind === "webp";
  const blob = await encodePhoto(await openPhoto(file, maxEdge), seeThrough ? "image/webp" : "image/jpeg", maxBytes);
  const name = file.name.replace(/\.[^.]*$/, "") || "photo";
  return new File([blob], `${name}.${blob.type.split("/")[1].replace("jpeg", "jpg")}`, { type: blob.type });
}

export const prepareLogo = (file: File) => preparePhoto(file, LOGO_LIMITS);

/** Prepare picked files for a gallery with `room` left, one at a time to spare a phone's memory. */
export async function preparePhotos(files: File[], room: number) {
  const ready: File[] = [];
  const failed: string[] = [];
  for (const file of files.filter(mayBePhoto)) {
    if (ready.length >= room) break;
    try {
      ready.push(await preparePhoto(file));
    } catch {
      failed.push(file.name);
    }
  }
  return { ready, failed };
}
