import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { openHandoff } from "@/lib/handoff/server";
import { Wanted } from "@/lib/handoff/shared";
import { rateLimitAsync } from "@/lib/rate-limit";

// POST /api/company/handoff: open a handoff, so a phone can send photos to this form.
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in again to use your phone." }, { status: 401 });
  const wanted = Wanted.safeParse(await request.json().catch(() => null));
  if (!wanted.success) return NextResponse.json({ error: "That request could not be read." }, { status: 400 });
  if (!(await rateLimitAsync(`handoff:${user.id}`, 60, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Too many codes in the last hour. Try again later." }, { status: 429 });
  }
  const handoff = await openHandoff(user.id, wanted.data);
  if (!handoff) return NextResponse.json({ error: "We couldn't make a code. Try again." }, { status: 500 });
  return NextResponse.json(handoff);
}
