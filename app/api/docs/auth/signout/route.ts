import { NextResponse } from "next/server";
import { endSession, fail, sameOrigin } from "@/lib/docs/server";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Request blocked.", 403);
  await endSession();
  return NextResponse.json({ ok: true });
}
