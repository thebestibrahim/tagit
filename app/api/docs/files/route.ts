import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { docRole, docsDb, fail, FILES_BUCKET, withDocsUser } from "@/lib/docs/server";
import { MAX_FILE_BYTES } from "@/lib/docs/shared";

const Upload = z.object({
  docId: z.uuid(),
  name: z.string().min(1).max(255),
  mime: z.string().max(150),
  size: z.number().int().positive(),
});

// Hands the browser a one-time upload address, so large files go straight to
// storage instead of through the server.
export const POST = withDocsUser(async ({ request, user }) => {
  const parsed = Upload.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("That file could not be read.", 400);
  const { docId, name, mime, size } = parsed.data;
  if (size > MAX_FILE_BYTES) return fail("Files can be up to 25 MB.", 413);
  const role = await docRole(docId, user.email);
  if (role !== "owner" && role !== "edit") return fail("You cannot add files to this document.", 403);

  const db = docsDb();
  const id = randomUUID();
  const path = `${docId}/${id}`;
  const { data, error } = await db.storage.from(FILES_BUCKET).createSignedUploadUrl(path);
  if (error) return fail("Could not start the upload.", 500);
  const { error: rowError } = await db
    .from("docs_files")
    .insert({ id, document_id: docId, path, name, mime: mime || "application/octet-stream", uploaded_by: user.email });
  if (rowError) return fail("Could not start the upload.", 500);
  return NextResponse.json({ url: `/api/docs/files/${id}`, uploadUrl: data.signedUrl });
});
