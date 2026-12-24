import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { findOwnRecords } from "@/lib/owner-lookup";
import { checkOtpProof } from "@/lib/otp";
import { normalizeEmail } from "@/lib/utils";
import { log } from "@/lib/logger";

const admin = createAdminClient();

// Step 3: save the choice. It covers every entry this person has on the piece,
// so someone who sold it and bought it back can't be half hidden.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { tag_id, email: rawEmail, verification, name_public } = body as {
    tag_id?: unknown;
    email?: unknown;
    verification?: unknown;
    name_public?: unknown;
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

  const { error } = await admin
    .from("ownership_records")
    .update({ name_public })
    .in("id", records.map((r) => r.id));
  if (error) {
    log.error("visibility", "Update failed", error);
    return NextResponse.json({ error: "We couldn't save that. Try again." }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
