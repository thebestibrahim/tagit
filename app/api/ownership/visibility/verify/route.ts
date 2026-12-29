import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { findOwnRecords } from "@/lib/owner-lookup";
import { BAD_CODE, consumeOtp } from "@/lib/otp";
import { normalizeEmail } from "@/lib/utils";

const admin = createAdminClient();

// Step 2: check the code, then hand back the owner's own name and setting.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { tag_id, email: rawEmail, code } = body as { tag_id?: unknown; email?: unknown; code?: unknown };

  if (typeof tag_id !== "string" || typeof rawEmail !== "string" || typeof code !== "string") {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  const email = normalizeEmail(rawEmail);

  const verification = await consumeOtp(admin, email, "visibility", code.trim());
  if (!verification) return NextResponse.json({ error: BAD_CODE }, { status: 400 });

  const [latest] = await findOwnRecords(admin, tag_id, email);
  if (!latest) return NextResponse.json({ error: BAD_CODE }, { status: 400 });

  return NextResponse.json({
    verification,
    name: latest.owner_name,
    display_name: latest.display_name || latest.owner_name,
    name_public: latest.name_public,
  });
}
