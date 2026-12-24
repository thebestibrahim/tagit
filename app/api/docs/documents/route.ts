import { NextResponse } from "next/server";
import { z } from "zod";
import { docsDb, fail, isUuid, listDocs, listFolders, withDocsUser } from "@/lib/docs/server";
import { cleanContent, contentText } from "@/lib/docs/shared";
import { getTemplate } from "@/lib/docs/templates";

export const GET = withDocsUser(async ({ request, user }) => {
  const q = new URL(request.url).searchParams;
  const folder = q.get("folder");
  if (folder && !isUuid(folder)) return fail("Folder not found.", 404);
  const [docs, folders] = await Promise.all([
    listDocs(user.email, q.get("q"), q.get("trash") === "1", folder),
    q.get("q") || q.get("trash") || folder ? [] : listFolders(user.email),
  ]);
  return NextResponse.json({ docs, folders });
});

const Create = z.object({
  title: z.string().max(300).optional(),
  template: z.string().max(40).optional(),
  team: z.boolean().optional(),
  folderId: z.uuid().nullish(),
});

export const POST = withDocsUser(async ({ request, user }) => {
  const parsed = Create.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Could not create the document.", 400);
  const { title, template, folderId } = parsed.data;
  let team = !!parsed.data.team;

  if (folderId) {
    const folder = (await listFolders(user.email)).find((f) => f.id === folderId);
    if (!folder) return fail("That folder no longer exists.", 404);
    team = folder.scope === "team";
  }

  const tpl = template ? getTemplate(template) : null;
  const content = cleanContent(tpl?.content ?? []);
  const { data, error } = await docsDb()
    .from("docs_documents")
    .insert({
      title: title ?? tpl?.title ?? "",
      icon: tpl?.icon ?? null,
      content,
      content_text: contentText(content),
      owner_email: user.email,
      updated_by: user.email,
      team_role: team ? "edit" : null,
      folder_id: folderId ?? null,
    })
    .select("id")
    .single();
  if (error) return fail("Could not create the document.", 500);
  return NextResponse.json({ id: data.id });
});
