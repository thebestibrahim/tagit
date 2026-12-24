import type { Metadata } from "next";
import { cache } from "react";
import { redirect } from "next/navigation";
import { docsBase, getDoc, getDocsUser } from "@/lib/docs/server";
import { EditorLoader } from "@/components/docs/editor-loader";
import { NotFound } from "@/components/docs/not-found";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ comment?: string }> };

const load = cache(async (id: string) => {
  const user = await getDocsUser();
  return { user, doc: user ? await getDoc(id, user.email) : null };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { doc } = await load((await params).id);
  return { title: doc ? doc.title || "Untitled" : "Not found" };
}

export default async function Page({ params, searchParams }: Props) {
  const { id } = await params;
  const { user, doc } = await load(id);
  if (!user) {
    const { comment } = await searchParams;
    const back = new URLSearchParams({ doc: id, ...(typeof comment === "string" && { comment }) });
    redirect(`${await docsBase()}/signin?${back}`);
  }
  if (!doc) return <NotFound email={user.email} />;
  return <EditorLoader key={doc.id} doc={doc} />;
}
