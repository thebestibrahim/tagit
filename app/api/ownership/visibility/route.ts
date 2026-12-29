import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { findOwnRecords } from "@/lib/owner-lookup";
import { checkOtpProof } from "@/lib/otp";
import { normalizeEmail } from "@/lib/utils";
import { parseDisplayName } from "@/lib/owner-visibility";
import { log } from "@/lib/logger";

const admin = createAdminClient();

// Step 3: save the choice. It covers every entry this person has on the piece,
// so someone who sold it and bought it back can't be half hidden.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { tag_id, email: rawEmail, verification, name_public, display_name } = body as {
    tag_id?: unknown;
    email?: unknown;
    verification?: unknown;
    name_public?: unknown;
    display_name?: unknown;
  };

  if (
    typeof tag_id !== "string" ||
    typeof rawEmail !== "string" ||
    typeof verification !== "string" ||
    typeof name_public !== "boolean"
  ) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  const email = normalizeEmail(rawEmail);

  if (!(await checkOtpProof(admin, verification, email, "visibility"))) {
    return NextResponse.json({ error: "That took a while, so confirm your email again." }, { status: 403 });
  }

  const records = await findOwnRecords(admin, tag_id, email);
  if (records.length === 0) {
    return NextResponse.json({ error: "We couldn't find you on this piece's record." }, { status: 404 });
  }

  // Going private leaves the display name alone, so it's there if they return.
  const change: { name_public: boolean; display_name?: string | null } = { name_public };
  if (name_public) {
    const displayName = parseDisplayName(display_name, records[0].owner_name);
    if (displayName === undefined) {
      return NextResponse.json({ error: "Enter the name you want to show." }, { status: 400 });
    }
    change.display_name = displayName;
  }

  const { error } = await admin
    .from("ownership_records")
    .update(change)
    .in("id", records.map((r) => r.id));
  if (error) {
    log.error("visibility", "Update failed", error);
    return NextResponse.json({ error: "We couldn't save that. Try again." }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
