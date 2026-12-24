import { NextResponse } from "next/server";
import { docRole, docsDb, fail, isUuid, withDocsUser } from "@/lib/docs/server";

// The list of saved versions, or one version's body with ?v=<id>.
export const GET = withDocsUser<{ id: string }>(async ({ request, user, params }) => {
  const role = await docRole(params.id, user.email);
  if (role !== "owner" && role !== "edit") return fail("Document not found.", 404);
  const v = new URL(request.url).searchParams.get("v");
  const table = docsDb().from("docs_versions");

  if (v) {
    if (!isUuid(v)) return fail("Version not found.", 404);
    const { data } = await table.select("id, title, content").eq("document_id", params.id).eq("id", v).maybeSingle();
    return data ? NextResponse.json({ version: data }) : fail("Version not found.", 404);
  }
  const { data, error } = await table
    .select("id, title, saved_by, created_at")
    .eq("document_id", params.id)
    .order("created_at", { ascending: false });
  return error ? fail("Could not load the history.", 500) : NextResponse.json({ versions: data });
});
