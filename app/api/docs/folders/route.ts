import { NextResponse } from "next/server";
import { z } from "zod";
import { docsDb, fail, listFolders, withDocsUser } from "@/lib/docs/server";

const Name = z.string().trim().min(1).max(80);

export const POST = withDocsUser(async ({ request, user }) => {
  const parsed = z
    .object({ name: Name, scope: z.enum(["private", "team"]) })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Give the folder a name.", 400);
  const { data, error } = await docsDb()
    .from("docs_folders")
    .insert({ ...parsed.data, owner_email: user.email })
    .select("id")
    .single();
  return error ? fail("Could not create the folder.", 500) : NextResponse.json({ id: data.id });
});

export const PATCH = withDocsUser(async ({ request, user }) => {
  const parsed = z.object({ id: z.uuid(), name: Name }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Give the folder a name.", 400);
  if (!(await listFolders(user.email)).some((f) => f.id === parsed.data.id)) return fail("Folder not found.", 404);
  const { error } = await docsDb().from("docs_folders").update({ name: parsed.data.name }).eq("id", parsed.data.id);
  return error ? fail("Could not rename the folder.", 500) : NextResponse.json({ ok: true });
});

// Removes the folder only. Its documents stay, outside any folder.
export const DELETE = withDocsUser(async ({ request, user }) => {
  const id = new URL(request.url).searchParams.get("id");
  const folder = (await listFolders(user.email)).find((f) => f.id === id);
  if (!folder) return fail("Folder not found.", 404);
  if (folder.owner_email !== user.email) return fail("Only the person who made this folder can remove it.", 403);
  const { error } = await docsDb().from("docs_folders").delete().eq("id", folder.id);
  return error ? fail("Could not remove the folder.", 500) : NextResponse.json({ ok: true });
});
