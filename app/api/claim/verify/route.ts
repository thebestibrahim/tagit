import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { BAD_CODE, consumeOtp } from "@/lib/otp";
import { normalizeEmail } from "@/lib/utils";

const admin = createAdminClient();

// Checks the emailed code before the claimant chooses who sees their name.
// Nothing is claimed yet: the returned proof goes to /api/claim with the choice.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { email, code } = body as { email?: unknown; code?: unknown };

  if (typeof email !== "string" || typeof code !== "string") {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const verification = await consumeOtp(admin, normalizeEmail(email), "claim", code.trim());
  if (!verification) return NextResponse.json({ error: BAD_CODE }, { status: 400 });

  return NextResponse.json({ verification });
}
