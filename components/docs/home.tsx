"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FilePlus, Upload } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { nameFromEmail } from "@/lib/docs/shared";
import { TEMPLATES } from "@/lib/docs/templates";
import { api, uploadFile } from "./api";
import { DocIcon, fail, sectionOf, useDocs } from "./shell";

const PLACE = { private: "Private", team: "Team", shared: "Shared with me" };

export function Home() {
  const { user, base, docs, createDoc, refresh } = useDocs();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);

  // Markdown, text and HTML become editable documents. Anything else (PDF,
  // Word, images) is attached to a new page so it can still be found and shared.
  async function importFile(file: File) {
    setImporting(true);
    try {
      const title = file.name.replace(/\.[^.]+$/, "");
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      const { id } = await api<{ id: string }>("/documents", "POST", { title });
      let content: unknown[];
      if (["md", "markdown", "txt", "html", "htm"].includes(ext)) {
        const { BlockNoteEditor } = await import("@blocknote/core");
        const editor = BlockNoteEditor.create();
        const text = await file.text();
        content = ext.startsWith("htm") ? await editor.tryParseHTMLToBlocks(text) : await editor.tryParseMarkdownToBlocks(text);
      } else {
        const url = await uploadFile(id, file);
        const type = file.type.startsWith("image/") ? "image" : "file";
        content = [{ type, props: { url, name: file.name } }, { type: "paragraph" }];
      }
      await api(`/documents/${id}`, "PUT", { baseVersion: 1, title, icon: null, content });
      router.push(`${base}/d/${id}`);
      await refresh();
    } catch (err) {
      fail(err);
    }
    setImporting(false);
  }

  return (
    <div className="td-home">
      <h1 className="page-title">Welcome, {user.name.split(" ")[0]}</h1>

      <h2 className="td-h">Start something</h2>
      <div className="td-cards">
        <button className="td-card" onClick={() => createDoc()}>
          <FilePlus size={20} />
          <strong>Blank page</strong>
          <span>Just start writing</span>
        </button>
        {TEMPLATES.map((t) => (
          <button key={t.id} className="td-card" onClick={() => createDoc({ template: t.id })}>
            <i>{t.icon}</i>
            <strong>{t.name}</strong>
            <span>{t.hint}</span>
          </button>
        ))}
        <button className="td-card" disabled={importing} onClick={() => input.current?.click()}>
          <Upload size={20} />
          <strong>{importing ? "Importing…" : "Import a file"}</strong>
          <span>Markdown and text become pages. PDF and Word are attached.</span>
        </button>
        <input
          ref={input}
          type="file"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void importFile(file);
          }}
        />
      </div>

      <h2 className="td-h">Recent</h2>
      {docs.length ? (
        <ul className="td-list">
          {docs.slice(0, 15).map((d) => (
            <li key={d.id}>
              <Link href={`${base}/d/${d.id}`} prefetch={false}>
                <DocIcon icon={d.icon} />
                <strong className="td-ellipsis">{d.title || "Untitled"}</strong>
                <span>{PLACE[sectionOf(d)]}</span>
                <span suppressHydrationWarning>
                  {formatDistanceToNow(new Date(d.updated_at), { addSuffix: true })}
                  {d.updated_by !== user.email && ` by ${nameFromEmail(d.updated_by)}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="page-desc">Your documents will show up here. Pick a template above to write the first one.</p>
      )}
    </div>
  );
}
