import { NextResponse } from "next/server";
import { docsDb, fail, withDocsUser } from "@/lib/docs/server";

export const PATCH = withDocsUser(async ({ request, user }) => {
  const body = await request.json().catch(() => ({}));
  const name = String(body?.name ?? "").trim().slice(0, 60);
  if (!name) return fail("Enter a name.", 400);
  const { error } = await docsDb().from("docs_users").update({ name }).eq("email", user.email);
  return error ? fail("Could not save your name.", 500) : NextResponse.json({ ok: true });
});
