import { NextResponse } from "next/server";
import { z } from "zod";
import { sendDocsCommentEmail } from "@/lib/email";
import { rateLimitAsync } from "@/lib/rate-limit";
import { docRole, docsDb, docsUrl, fail, getDoc, isUuid, withDocsUser } from "@/lib/docs/server";
import { mentions, recipients } from "@/lib/docs/comments";

type P = { id: string };
const FIELDS = "id, parent_id, block_id, quote, body, resolved_at, created_at, author:docs_users(email, name)";

export const GET = withDocsUser<P>(async ({ user, params }) => {
  if (!(await docRole(params.id, user.email))) return fail("Document not found.", 404);
  const { data, error } = await docsDb()
    .from("docs_comments")
    .select(FIELDS)
    .eq("document_id", params.id)
    .order("created_at")
    .limit(1000);
  return error ? fail("Could not load comments.", 500) : NextResponse.json({ comments: data });
});

const New = z.object({
  body: z.string().trim().min(1).max(4000),
  parentId: z.uuid().nullish(),
  blockId: z.string().max(100).nullish(),
  quote: z.string().max(500).nullish(),
});

// Anyone who can open the document can comment on it.
export const POST = withDocsUser<P>(async ({ request, user, params }) => {
  const parsed = New.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Write a comment first. It can be up to 4,000 characters.", 400);
  const doc = await getDoc(params.id, user.email);
  if (!doc || doc.trashed_at) return fail("Document not found.", 404);
  const { body, parentId, blockId, quote } = parsed.data;
  const db = docsDb();

  let thread: string[] = [];
  if (parentId) {
    const { data } = await db
      .from("docs_comments")
      .select("id, parent_id, author_email")
      .eq("document_id", doc.id)
      .or(`id.eq.${parentId},parent_id.eq.${parentId}`);
    if (!data?.some((c) => c.id === parentId && !c.parent_id)) return fail("That conversation was deleted.", 404);
    thread = data.map((c) => c.author_email as string);
    // A reply reopens a resolved conversation.
    await db.from("docs_comments").update({ resolved_at: null, resolved_by: null }).eq("id", parentId);
  }

  const { data: comment, error } = await db
    .from("docs_comments")
    .insert({
      document_id: doc.id,
      parent_id: parentId ?? null,
      block_id: parentId ? null : blockId ?? null,
      quote: parentId ? null : quote ?? null,
      body,
      author_email: user.email,
    })
    .select(FIELDS)
    .single();
  if (error) return fail("Could not add your comment. Please try again.", 500);

  // Only people who can still open the document hear about it.
  const { data: users } = await db.from("docs_users").select("email");
  const known = [...new Set([...(users ?? []).map((u) => u.email as string), ...doc.members.map((m) => m.email)])];
  const mentioned = mentions(body, known);
  const to = recipients({ author: user.email, owner: doc.owner_email, thread, mentioned });
  const roles = await Promise.all(to.map((email) => docRole(doc.id, email)));
  const noAccess = mentioned.filter((email) => email !== user.email && !roles[to.indexOf(email)]);

  const results = await Promise.allSettled(
    to
      .filter((_, i) => roles[i])
      .map(async (email) => {
        if (!(await rateLimitAsync(`docs-comment:${user.email}`, 200, 60 * 60 * 1000))) throw new Error("rate limited");
        await sendDocsCommentEmail(email, {
          from: user.name,
          title: doc.title.trim() || "Untitled",
          body,
          quote: quote ?? null,
          kind: mentioned.includes(email) ? "mention" : parentId ? "reply" : "comment",
          url: docsUrl(request, `/d/${doc.id}?comment=${parentId ?? comment.id}`),
        });
      })
  );
  const failed = results.filter((r) => r.status === "rejected");
  for (const f of failed) console.error("[docs] comment email failed", (f as PromiseRejectedResult).reason);
  return NextResponse.json({ comment, notified: results.length - failed.length, failed: failed.length, noAccess });
});

export const PATCH = withDocsUser<P>(async ({ request, user, params }) => {
  const parsed = z.object({ id: z.uuid(), resolved: z.boolean() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("That request was not understood.", 400);
  if (!(await docRole(params.id, user.email))) return fail("Document not found.", 404);
  const { id, resolved } = parsed.data;
  const { error } = await docsDb()
    .from("docs_comments")
    .update({ resolved_at: resolved ? new Date().toISOString() : null, resolved_by: resolved ? user.email : null })
    .eq("document_id", params.id)
    .eq("id", id)
    .is("parent_id", null);
  return error ? fail("Could not update the conversation.", 500) : NextResponse.json({ ok: true });
});

export const DELETE = withDocsUser<P>(async ({ request, user, params }) => {
  const id = new URL(request.url).searchParams.get("id");
  const role = await docRole(params.id, user.email);
  if (!role || !isUuid(id)) return fail("Comment not found.", 404);
  let query = docsDb().from("docs_comments").delete().eq("document_id", params.id).eq("id", id);
  if (role !== "owner") query = query.eq("author_email", user.email);
  const { data, error } = await query.select("id");
  if (error) return fail("Could not delete the comment.", 500);
  return data.length ? NextResponse.json({ ok: true }) : fail("You can only delete your own comments.", 403);
});
