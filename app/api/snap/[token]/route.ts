import { NextResponse } from "next/server";
import { phoneState, receivePhoto } from "@/lib/handoff/server";
import { TARGETS, type Target } from "@/lib/handoff/shared";
import { imageErrorResponse, validateImageBytes } from "@/lib/upload";

// The phone's side of a photo handoff. There is no sign-in: the link from the
// QR code is the key. It can only add photos to one open form.
type Context = { params: Promise<{ token: string }> };
const MAX_SIZE = 4.5 * 1024 * 1024;

export async function GET(_request: Request, { params }: Context) {
  const state = await phoneState((await params).token);
  if (!state) return NextResponse.json({ error: "This code has expired." }, { status: 410 });
  return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, { params }: Context) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const target = form?.get("target");
  if (!(file instanceof File) || !(TARGETS as readonly unknown[]).includes(target)) {
    return NextResponse.json({ error: "That photo could not be read." }, { status: 400 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const image = validateImageBytes(bytes, file.type, { allow: ["jpeg", "png", "webp"], maxBytes: MAX_SIZE });
  if (!image.ok) {
    const { message, status } = imageErrorResponse(image.error);
    return NextResponse.json({ error: message }, { status });
  }
  const result = await receivePhoto((await params).token, target as Target, bytes, image.image);
  return result.ok ? NextResponse.json({ id: result.id }) : NextResponse.json({ error: result.error }, { status: result.status });
}
