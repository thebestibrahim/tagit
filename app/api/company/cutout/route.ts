import { NextResponse } from "next/server";
import sharp from "sharp";
import { getUser } from "@/lib/auth";
import { findItem, loadModel } from "@/lib/cutout/model";
import { MAX_REQUEST_BYTES, MODEL_EDGE } from "@/lib/cutout/shared";
import { rateLimitAsync } from "@/lib/rate-limit";

export const maxDuration = 60;

// GET /api/company/cutout: wake the model, so the first photo doesn't wait for it.
export async function GET() {
  if (!(await getUser())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await loadModel();
  return new NextResponse(null, { status: 204 });
}

// POST /api/company/cutout: a small copy of a photo in, a greyscale PNG out that
// is white where the item is. Nothing is stored.
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "That photo is too large." }, { status: 413 });
  }
  if (!(await rateLimitAsync(`cutout:${user.id}`, 300, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many photos in the last hour. Try again later." }, { status: 429 });
  }

  const body = Buffer.from(await request.arrayBuffer());
  let rgb: Buffer;
  try {
    rgb = await sharp(body, { limitInputPixels: MODEL_EDGE * MODEL_EDGE })
      .resize(MODEL_EDGE, MODEL_EDGE, { fit: "fill" })
      .flatten({ background: "#ffffff" })
      .toColourspace("srgb")
      .raw()
      .toBuffer();
    if (rgb.length !== MODEL_EDGE * MODEL_EDGE * 3) throw new Error("not a colour photo");
  } catch {
    return NextResponse.json({ error: "That photo could not be read." }, { status: 400 });
  }

  const found = await findItem(rgb);
  const mask = await sharp(found, { raw: { width: MODEL_EDGE, height: MODEL_EDGE, channels: 1 } }).png().toBuffer();
  return new NextResponse(new Uint8Array(mask), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
}
