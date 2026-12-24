// Reads PDFs in the browser with Mozilla's pdf.js (Apache-2.0). Files are never
// sent to a conversion service.
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { addDots, addLinks, pdfToBlocks, type Block, type Box, type PdfImage, type PdfItem, type PdfPage } from "@/lib/docs/pdf-layout";

const MAX_PAGES = 300;
const MAX_IMAGES = 60;

async function library() {
  const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  lib.GlobalWorkerOptions.workerSrc ||= new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  return lib;
}

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const lib = await library();
  try {
    return await lib.getDocument({ data: new Uint8Array(data), wasmUrl: "/pdfjs/", disableWorkerRendering: true, fontExtraProperties: true }).promise;
  } catch (err) {
    const name = (err as Error).name;
    if (name === "PasswordException") throw new Error("This PDF is locked with a password. Remove the password and try again.");
    throw new Error("This file could not be read as a PDF.");
  }
}

type Matrix = number[];
const times = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

type RawImage = { width: number; height: number; bitmap?: CanvasImageSource; data?: Uint8ClampedArray | Uint8Array };

async function toFile(img: RawImage, name: string): Promise<File | null> {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const g = canvas.getContext("2d")!;
  if (img.bitmap) g.drawImage(img.bitmap, 0, 0, canvas.width, canvas.height);
  else if (img.data) {
    const count = img.width * img.height;
    const step = img.data.length / count;
    if (step !== 3 && step !== 4) return null; // one-bit masks are decoration
    const px = new ImageData(img.width, img.height);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) px.data[i * 4 + k] = img.data[i * step + k];
      px.data[i * 4 + 3] = step === 4 ? img.data[i * 4 + 3] : 255;
    }
    g.putImageData(px, 0, 0);
  } else return null;
  const png = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!png) return null;
  if (png.size < 400_000) return new File([png], `${name}.png`, { type: "image/png" });
  // Photographs: far smaller as JPEG. Paint white behind any transparency.
  g.globalCompositeOperation = "destination-over";
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  const jpg = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
  return jpg && new File([jpg], `${name}.jpg`, { type: "image/jpeg" });
}

async function readPage(
  page: PDFPageProxy,
  upload: (f: File) => Promise<string>,
  budget: { images: number; urls: Map<string, string> }
): Promise<PdfPage> {
  const lib = await library();
  const view = page.getViewport({ scale: 1 });
  const [content, ops, notes] = await Promise.all([page.getTextContent(), page.getOperatorList(), page.getAnnotations()]);

  const links = notes
    .filter((n) => n.subtype === "Link" && /^(https?:|mailto:)/i.test(n.url ?? ""))
    .map((n) => {
      const [, , , , x1, y1] = times(view.transform, [1, 0, 0, 1, n.rect[0], n.rect[1]]);
      const [, , , , x2, y2] = times(view.transform, [1, 0, 0, 1, n.rect[2], n.rect[3]]);
      return { url: n.url as string, left: Math.min(x1, x2), right: Math.max(x1, x2), top: Math.min(y1, y2), bottom: Math.max(y1, y2) };
    });

  const fontName = (id: string): string => {
    try {
      return page.commonObjs.has(id) ? String(page.commonObjs.get(id)?.name ?? "") : "";
    } catch {
      return "";
    }
  };

  const items: PdfItem[] = [];
  for (const it of content.items) {
    if (!("str" in it) || !it.str) continue;
    const m = times(view.transform, it.transform);
    if (Math.abs(m[1]) > Math.abs(m[0])) continue; // sideways margin text
    const size = Math.hypot(m[2], m[3]);
    const name = fontName(it.fontName);
    items.push({
      text: it.str,
      x: m[4],
      y: m[5],
      width: it.width,
      size,
      bold: /bold|black|heavy|semibold|demi/i.test(name),
      italic: /italic|oblique/i.test(name),
    });
  }

  const images: PdfImage[] = [];
  const dots: Box[] = [];
  const letters = items.reduce((n, i) => n + i.text.length, 0);
  let ctm: Matrix = view.transform;
  const stack: Matrix[] = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i];
    if (fn === lib.OPS.save) stack.push(ctm);
    else if (fn === lib.OPS.restore) ctm = stack.pop() ?? ctm;
    else if (fn === lib.OPS.transform) ctm = times(ctm, Array.from(args as ArrayLike<number>));
    else if (fn === lib.OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (args?.[0]) ctm = times(ctm, Array.from(args[0] as ArrayLike<number>));
    } else if (fn === lib.OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (fn === lib.OPS.constructPath && args?.[2]) {
      const [x1, y1, x2, y2] = Array.from(args[2] as ArrayLike<number>);
      const [, , , , ax, ay] = times(ctm, [1, 0, 0, 1, x1, y1]);
      const [, , , , bx, by] = times(ctm, [1, 0, 0, 1, x2, y2]);
      const w = Math.abs(bx - ax);
      const h = Math.abs(by - ay);
      if (w > 1.5 && w < 8 && w / h > 0.75 && w / h < 1.34)
        dots.push({ left: Math.min(ax, bx), right: Math.max(ax, bx), top: Math.min(ay, by), bottom: Math.max(ay, by) });
    } else if (fn === lib.OPS.paintImageXObject && budget.images > 0) {
      const width = Math.hypot(ctm[0], ctm[1]);
      const height = Math.hypot(ctm[2], ctm[3]);
      if (width < 36 || height < 36) continue; // icons and rules
      if (letters > 50 && width * height > view.width * view.height * 0.85) continue; // page background
      const id = String(args[0]);
      const top = Math.min(ctm[5], ctm[5] + ctm[3]);
      const left = Math.min(ctm[4], ctm[4] + ctm[0]);
      try {
        let url = id.startsWith("g_") ? budget.urls.get(id) : undefined;
        if (!url) {
          const store = id.startsWith("g_") ? page.commonObjs : page.objs;
          const raw = await new Promise<RawImage | null>((resolve) => {
            const t = setTimeout(() => resolve(null), 8000);
            store.get(id, (v: RawImage) => (clearTimeout(t), resolve(v)));
          });
          const file = raw && (await toFile(raw, `image-${page.pageNumber}-${images.length + 1}`));
          if (!file) continue;
          url = await upload(file);
          budget.images--;
          budget.urls.set(id, url);
        }
        images.push({ x: left, y: top, width, height, url });
      } catch (err) {
        console.warn("[docs] skipped one PDF image", err);
      }
    }
  }
  return { width: view.width, height: view.height, items: addLinks(addDots(items, dots), links), images };
}

/** A PDF's text, headings, lists, tables and pictures as editable blocks. */
export async function convertPdf(
  data: ArrayBuffer,
  upload: (f: File) => Promise<string>,
  onProgress?: (page: number, total: number) => void
): Promise<Block[]> {
  const pdf = await openPdf(data);
  try {
    if (pdf.numPages > MAX_PAGES) throw new Error(`This PDF has ${pdf.numPages} pages. Up to ${MAX_PAGES} can become editable, so keep this one as a PDF.`);
    const budget = { images: MAX_IMAGES, urls: new Map<string, string>() };
    // Check for text before uploading any pictures: a scan has nothing to edit.
    let letters = 0;
    for (let n = 1; n <= Math.min(pdf.numPages, 5) && letters < 20; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      letters += content.items.reduce((s, it) => s + ("str" in it ? it.str.trim().length : 0), 0);
    }
    if (letters < 20) throw new Error("This PDF is a scan or picture, so there is no text to edit. Keep it as a PDF instead.");
    const pages: PdfPage[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      onProgress?.(n, pdf.numPages);
      const page = await pdf.getPage(n);
      pages.push(await readPage(page, upload, budget));
      page.cleanup();
    }
    return pdfToBlocks(pages);
  } finally {
    void pdf.loadingTask.destroy();
  }
}
