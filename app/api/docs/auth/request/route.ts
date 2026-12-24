import { randomInt } from "crypto";
import { NextResponse } from "next/server";
import { sendDocsCodeEmail } from "@/lib/email";
import { getIp, rateLimitAsync } from "@/lib/rate-limit";
import { docsDb, fail, hashCode, sameOrigin } from "@/lib/docs/server";
import { teamEmail } from "@/lib/docs/shared";

const WINDOW = 15 * 60 * 1000;

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("Request blocked.", 403);
  const body = await request.json().catch(() => ({}));
  const email = teamEmail(body?.email);
  if (!email) return fail("Use your @tagitlux.com email address.", 400);

  // Humane limits: a whole office can share one IP.
  if (
    !(await rateLimitAsync(`docs-code:${email}`, 8, WINDOW)) ||
    !(await rateLimitAsync(`docs-code-ip:${getIp(request)}`, 40, WINDOW))
  ) {
    return fail("Too many codes requested. Try again in a few minutes.", 429);
  }

  const code = randomInt(100000, 1000000).toString();
  const { error } = await docsDb().from("docs_login_codes").insert({
    email,
    code_hash: hashCode(email, code),
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });
  if (error) return fail("Could not create a code. Please try again.", 500);

  try {
    await sendDocsCodeEmail(email, code);
  } catch (err) {
    console.error("[docs] sign-in email failed", err);
    return fail("The email could not be sent. Please try again.", 502);
  }
  return NextResponse.json({ ok: true });
}
