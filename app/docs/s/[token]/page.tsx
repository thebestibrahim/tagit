import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { docsDb } from "@/lib/docs/server";
import { withShareToken } from "@/lib/docs/shared";
import { Wordmark } from "@/components/ui/Wordmark";
import { ReaderLoader } from "@/components/docs/editor-loader";

type Props = { params: Promise<{ token: string }> };

const load = cache(async (token: string) => {
  if (!/^[\w-]{32}$/.test(token)) return null;
  const { data } = await docsDb()
    .from("docs_documents")
    .select("title, icon, content, updated_at")
    .eq("share_token", token)
    .is("trashed_at", null)
    .maybeSingle();
  return data;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const doc = await load((await params).token);
  return { title: doc ? doc.title || "Untitled" : "Not found", referrer: "no-referrer" };
}

export default async function Page({ params }: Props) {
  const { token } = await params;
  const doc = await load(token);
  if (!doc) notFound();
  return (
    <div className="td-public">
      <header className="td-public-bar">
        <Wordmark height={18} withIcon />
        <span>Shared document</span>
      </header>
      <main className="td-page">
        {doc.icon && <div className="td-icon-static">{doc.icon}</div>}
        <h1 className="td-title">{doc.title || "Untitled"}</h1>
        <ReaderLoader content={withShareToken(doc.content, token)} />
      </main>
    </div>
  );
}
