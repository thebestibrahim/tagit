import { randomBytes, randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { sendDocsInviteEmail } from "@/lib/email";
import { rateLimitAsync } from "@/lib/rate-limit";
import { docRole, docsDb, docsUrl, fail, FILES_BUCKET, getDoc, listFolders, withDocsUser } from "@/lib/docs/server";
import { cleanContent, contentText, remapFiles, teamEmail } from "@/lib/docs/shared";

type P = { id: string };
const MAX_BODY = 3 * 1024 * 1024;

export const GET = withDocsUser<P>(async ({ user, params }) => {
  const doc = await getDoc(params.id, user.email);
  return doc ? NextResponse.json({ doc }) : fail("Document not found.", 404);
});

const Save = z.object({
  baseVersion: z.number().int(),
  title: z.string().max(300),
  icon: z.string().max(16).nullable(),
  content: z.array(z.record(z.string(), z.unknown())),
  force: z.boolean().optional(),
});

// Autosave.
export const PUT = withDocsUser<P>(async ({ request, user, params }) => {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return fail("This document is too large to save. Split it into two.", 413);
  let json: unknown = null;
  try {
    json = JSON.parse(raw);
  } catch {}
  const parsed = Save.safeParse(json);
  if (!parsed.success || !(await docRole(params.id, user.email))) return fail("Document not found.", 404);

  const { baseVersion, title, icon, force } = parsed.data;
  const content = cleanContent(parsed.data.content);
  const { data, error } = await docsDb().rpc("docs_save", {
    p_doc: params.id,
    p_email: user.email,
    p_base: baseVersion,
    p_title: title,
    p_icon: icon,
    p_content: content,
    p_text: contentText(content),
    p_force: !!force,
  });
  if (error) return fail("Could not save. We will keep trying.", 500);
  if (data.status === "ok") return NextResponse.json({ version: data.version });
  if (data.status === "conflict") return NextResponse.json({ conflict: true, ...data }, { status: 409 });
  return data.status === "forbidden" ? fail("You can view this document but not edit it.", 403) : fail("Document not found.", 404);
});

const Role = z.enum(["view", "edit"]);
const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("duplicate") }),
  z.object({ action: z.literal("trash") }),
  z.object({ action: z.literal("restore") }),
  z.object({ action: z.literal("move"), folderId: z.uuid().nullable(), scope: z.enum(["private", "team"]) }),
  z.object({ action: z.literal("team"), role: Role.nullable() }),
  z.object({ action: z.literal("link"), on: z.boolean() }),
  z.object({ action: z.literal("invite"), email: z.string(), role: Role }),
  z.object({ action: z.literal("uninvite"), email: z.string() }),
]);

export const POST = withDocsUser<P>(async ({ request, user, params }) => {
  const parsed = Action.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("That request was not understood.", 400);
  const doc = await getDoc(params.id, user.email);
  if (!doc) return fail("Document not found.", 404);
  const db = docsDb();
  const a = parsed.data;

  if (a.action === "duplicate") {
    // Files get their own rows (same stored object), so the copy keeps its
    // images even for people who cannot open the original.
    const { data: files } = await db.from("docs_files").select("id, path, name, mime").eq("document_id", doc.id);
    const ids = new Map((files ?? []).map((f) => [f.id as string, randomUUID() as string]));
    const content = remapFiles(doc.content, ids);
    const { data, error } = await db
      .from("docs_documents")
      .insert({
        title: `${doc.title || "Untitled"} (copy)`.slice(0, 300),
        icon: doc.icon,
        content,
        content_text: contentText(content),
        owner_email: user.email,
        updated_by: user.email,
      })
      .select("id")
      .single();
    if (error) return fail("Could not duplicate the document.", 500);
    if (files?.length) {
      await db.from("docs_files").insert(
        files.map((f) => ({ ...f, id: ids.get(f.id)!, document_id: data.id, uploaded_by: user.email }))
      );
    }
    return NextResponse.json({ id: data.id });
  }

  if (doc.role !== "owner") return fail("Only the owner can do that.", 403);

  const update = async (values: Record<string, unknown>) => {
    const { error } = await db.from("docs_documents").update(values).eq("id", doc.id);
    if (error) return fail("Could not update the document.", 500);
    return NextResponse.json({ doc: await getDoc(doc.id, user.email) });
  };

  switch (a.action) {
    case "trash":
      return update({ trashed_at: new Date().toISOString() });
    case "restore":
      return update({ trashed_at: null });
    case "move": {
      // A place is a section plus an optional folder in it. Moving into Team
      // opens the document to the team; moving to Private closes it again.
      if (a.folderId) {
        const folder = (await listFolders(user.email)).find((f) => f.id === a.folderId);
        if (!folder || folder.scope !== a.scope) return fail("That folder no longer exists.", 404);
      }
      return update({ folder_id: a.folderId, team_role: a.scope === "team" ? doc.team_role ?? "edit" : null });
    }
    case "team":
      // Private and team folders are separate, so crossing over leaves the folder.
      return update({ team_role: a.role, ...(!!a.role !== !!doc.team_role && { folder_id: null }) });
    case "link":
      // Turning the link off and on again issues a new address.
      return update({ share_token: a.on ? doc.share_token ?? randomBytes(24).toString("base64url") : null });
    case "invite": {
      const email = teamEmail(a.email);
      if (!email) return fail("Invites are for @tagitlux.com addresses. Use a public link for anyone else.", 400);
      if (email === user.email) return fail("You already own this document.", 400);
      const isNew = !doc.members.some((m) => m.email === email);
      const { error } = await db
        .from("docs_members")
        .upsert({ document_id: doc.id, email, role: a.role }, { onConflict: "document_id,email" });
      if (error) return fail("Could not send the invite.", 500);
      let emailed = false;
      if (isNew && (await rateLimitAsync(`docs-invite:${user.email}`, 40, 60 * 60 * 1000))) {
        emailed = await sendDocsInviteEmail(email, {
          from: user.name,
          title: doc.title || "Untitled",
          role: a.role,
          url: docsUrl(request, `/d/${doc.id}`),
        }).then(
          () => true,
          (err) => (console.error("[docs] invite email failed", err), false)
        );
      }
      return NextResponse.json({ doc: await getDoc(doc.id, user.email), isNew, emailed });
    }
    case "uninvite": {
      const { error } = await db.from("docs_members").delete().eq("document_id", doc.id).eq("email", a.email);
      if (error) return fail("Could not remove them.", 500);
      return NextResponse.json({ doc: await getDoc(doc.id, user.email) });
    }
  }
});

// Permanent, and only from the trash.
export const DELETE = withDocsUser<P>(async ({ user, params }) => {
  const doc = await getDoc(params.id, user.email);
  if (!doc) return fail("Document not found.", 404);
  if (doc.role !== "owner") return fail("Only the owner can do that.", 403);
  if (!doc.trashed_at) return fail("Move the document to the trash first.", 400);

  const db = docsDb();
  const { data: files } = await db.from("docs_files").select("path").eq("document_id", doc.id);
  const { error } = await db.from("docs_documents").delete().eq("id", doc.id);
  if (error) return fail("Could not delete the document.", 500);

  // A duplicate may still point at the same stored object.
  const paths = [...new Set((files ?? []).map((f) => f.path as string))];
  if (paths.length) {
    const { data: used, error: usedError } = await db.from("docs_files").select("path").in("path", paths);
    const keep = new Set((used ?? []).map((f) => f.path));
    const gone = usedError ? [] : paths.filter((p) => !keep.has(p));
    if (gone.length) await db.storage.from(FILES_BUCKET).remove(gone);
  }
  return NextResponse.json({ ok: true });
});
