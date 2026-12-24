import { NextResponse } from "next/server";
import { docRole, docsDb, fail, FILES_BUCKET, getDocsUser, isUuid } from "@/lib/docs/server";

// Safe to show in the browser. Anything else (HTML, SVG, Office files) downloads.
const INLINE = /^(image\/(png|jpe?g|gif|webp|avif)|application\/pdf|video\/|audio\/)/;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return fail("File not found.", 404);
  const db = docsDb();
  const { data: file } = await db
    .from("docs_files")
    .select("path, name, mime, document_id, docs_documents(share_token, trashed_at)")
    .eq("id", id)
    .maybeSingle();
  if (!file) return fail("File not found.", 404);

  const doc = file.docs_documents as unknown as { share_token: string | null; trashed_at: string | null };
  const query = new URL(request.url).searchParams;
  const token = query.get("s");
  const download = query.has("download");
  let allowed = !!token && token === doc.share_token && !doc.trashed_at;
  if (!allowed) {
    const user = await getDocsUser();
    allowed = !!user && !!(await docRole(file.document_id, user.email));
  }
  if (!allowed) return fail("File not found.", 404);

  const { data, error } = await db.storage
    .from(FILES_BUCKET)
    .createSignedUrl(file.path, 300, INLINE.test(file.mime) && !download ? undefined : { download: file.name });
  if (error) return fail("File not found.", 404);
  return NextResponse.redirect(data.signedUrl, { status: 302, headers: { "Cache-Control": "private, max-age=240" } });
}
