import { randomInt } from "crypto";
import { compare, hash } from "bcryptjs";
import type { createAdminClient } from "@/lib/supabase/admin";
import { sendOtpEmail } from "@/lib/email";

type AdminClient = ReturnType<typeof createAdminClient>;
export type OtpPurpose = "claim" | "transfer" | "visibility";

/**
 * One message for every way a code can fail. Separate ones ("no code found",
 * "incorrect code") tell a stranger whether an email is on a private record.
 */
export const BAD_CODE = "That code isn't right, or it has expired. Check it, or go back and get a new one.";

/** Replace any unused code for this email and purpose, and email a new one. */
export async function issueOtp(admin: AdminClient, email: string, purpose: OtpPurpose): Promise<void> {
  await admin
    .from("otp_codes")
    .update({ is_used: true })
    .eq("email", email)
    .eq("purpose", purpose)
    .eq("is_used", false);

  const code = randomInt(100000, 1000000).toString();
  const { error } = await admin.from("otp_codes").insert({
    email,
    code_hash: await hash(code, 10),
    purpose,
    attempts: 0,
    is_used: false,
    expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });
  if (error) throw new Error(`Could not store code: ${error.message}`);

  await sendOtpEmail(email, code, purpose);
}

/**
 * Check a code and use it up. Returns the code's id, which is the caller's
 * proof of identity for the next step, or null if the code is no good.
 */
export async function consumeOtp(
  admin: AdminClient,
  email: string,
  purpose: OtpPurpose,
  code: string
): Promise<string | null> {
  const { data } = await admin
    .from("otp_codes")
    .select("id, code_hash, attempts")
    .eq("email", email)
    .eq("purpose", purpose)
    .eq("is_used", false)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1);

  const otp = ((data ?? []) as { id: string; code_hash: string; attempts: number }[])[0];
  if (!otp || otp.attempts >= 5) return null;

  if (!(await compare(code, otp.code_hash))) {
    await admin.from("otp_codes").update({ attempts: otp.attempts + 1 }).eq("id", otp.id);
    return null;
  }

  // Only one caller can flip it, so a code can't be used twice at once.
  const { data: used } = await admin
    .from("otp_codes")
    .update({ is_used: true })
    .eq("id", otp.id)
    .eq("is_used", false)
    .select("id");
  return (used ?? []).length === 1 ? otp.id : null;
}

/** True if `id` is a recently used code for this email and purpose. */
export async function checkOtpProof(
  admin: AdminClient,
  id: string,
  email: string,
  purpose: OtpPurpose
): Promise<boolean> {
  const { data } = await admin
    .from("otp_codes")
    .select("email, purpose, is_used, created_at")
    .eq("id", id)
    .maybeSingle();
  const otp = data as { email: string; purpose: string; is_used: boolean; created_at: string } | null;
  return (
    !!otp &&
    otp.is_used &&
    otp.purpose === purpose &&
    otp.email === email &&
    new Date(otp.created_at).getTime() > Date.now() - 30 * 60 * 1000
  );
}
