import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { findOwnRecords } from "@/lib/owner-lookup";
import { issueOtp } from "@/lib/otp";
import { getIp, rateLimitAsync } from "@/lib/rate-limit";
import { normalizeEmail } from "@/lib/utils";
import { log } from "@/lib/logger";

const admin = createAdminClient();
const WINDOW = 15 * 60 * 1000;

// Step 1 of changing your visibility: email a code to someone on the record.
// The answer is the same whether or not the email is on it, and the work runs
// after the response, so this can't be used to find out who a private owner is.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { tag_id, email: rawEmail } = body as { tag_id?: unknown; email?: unknown };

  if (typeof tag_id !== "string" || typeof rawEmail !== "string" || !rawEmail.includes("@")) {
    return NextResponse.json({ error: "Enter the email on the record." }, { status: 400 });
  }
  const email = normalizeEmail(rawEmail);

  const allowed =
    (await rateLimitAsync(`visibility-code:${email}`, 5, WINDOW)) &&
    (await rateLimitAsync(`visibility-code-ip:${getIp(request)}`, 20, WINDOW));
  if (!allowed) {
    return NextResponse.json({ error: "That's a lot of codes. Try again in a few minutes." }, { status: 429 });
  }

  after(async () => {
    try {
      const records = await findOwnRecords(admin, tag_id, email);
      if (records.length > 0) await issueOtp(admin, email, "visibility");
    } catch (err) {
      log.error("visibility", "Code email failed", err);
    }
  });

  return NextResponse.json({ success: true });
}
