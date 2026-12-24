import { NextResponse } from "next/server";
import { rateLimitAsync } from "@/lib/rate-limit";
import { docsDb, fail, hashCode, sameOrigin, startSession } from "@/lib/docs/server";
import { nameFromEmail, teamEmail } from "@/lib/docs/shared";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Request blocked.", 403);
  const body = await request.json().catch(() => ({}));
  const email = teamEmail(body?.email);
  const code = String(body?.code ?? "").replace(/\s/g, "");
  if (!email || !/^\d{6}$/.test(code)) return fail("Enter the 6-digit code from your email.", 400);
  if (!(await rateLimitAsync(`docs-verify:${email}`, 30, 15 * 60 * 1000))) {
    return fail("Too many attempts. Try again in a few minutes.", 429);
  }

  const db = docsDb();
  const { data: ok, error } = await db.rpc("docs_verify_code", {
    p_email: email,
    p_hash: hashCode(email, code),
  });
  if (error) return fail("Could not check the code. Please try again.", 500);
  if (!ok) return fail("That code is wrong or has expired. Request a new one if it keeps failing.", 400);

  // Create on first sign-in, but never overwrite a name they have set.
  await db.from("docs_users").upsert({ email, name: nameFromEmail(email) }, { onConflict: "email", ignoreDuplicates: true });
  await db.from("docs_users").update({ last_seen_at: new Date().toISOString() }).eq("email", email);
  await startSession(email);

  // Housekeeping: used-up codes and ended sessions do not need keeping.
  const now = Date.now();
  await Promise.all([
    db.from("docs_login_codes").delete().lt("expires_at", new Date(now - 86_400_000).toISOString()),
    db.from("docs_sessions").delete().lt("expires_at", new Date(now).toISOString()),
  ]);
  return NextResponse.json({ ok: true });
}
