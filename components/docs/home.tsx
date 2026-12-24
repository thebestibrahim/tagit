"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, FileText, PencilLine, Plus, Search, Upload } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { greetingName, nameFromEmail, type DocMeta } from "@/lib/docs/shared";
import { TEMPLATES } from "@/lib/docs/templates";
import { api, uploadFile } from "./api";
import { DocIcon, DocMenu, fail, PlaceItems, sectionOf, useDocs } from "./shell";

const PLACE = { private: "Private", team: "Team", shared: "Shared with me" };

type PdfChoice = { editable: boolean; keep: boolean };
type Tab = "all" | keyof typeof PLACE;
const TABS: [Tab, string][] = [["all", "All"], ["private", "Private"], ["team", "Team"], ["shared", "Shared with me"]];
const EMPTY: Record<Tab, string> = {
  all: "Nothing here yet. Start with a template above, or a blank document.",
  private: "Nothing private yet. Documents here are only visible to you and people you invite.",
  team: "The team has no shared documents yet. Move one to Team and everyone at Tagit can open it.",
  shared: "Nobody has shared a document with you by name yet.",
};

// The viewer's clock, which the server cannot know. Null until the page is live.
const opened = typeof window === "undefined" ? null : new Date();
const never = () => () => {};

export function Home() {
  const { user, base, docs, folders, createDoc, refresh, openSearch } = useDocs();
  const now = useSyncExternalStore(never, () => opened, () => null);
  const [tab, setTab] = useState<Tab>("all");
  const [all, setAll] = useState(false);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  // Markdown, text and HTML become editable documents. Anything else (PDF,
  // Word, images) is attached to a new page so it can still be found and shared.
  async function importFile(file: File, pdf?: PdfChoice) {
    if (/\.pdf$/i.test(file.name) && !pdf) return setPdfFile(file);
    setImporting(true);
    try {
      const title = file.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim().slice(0, 300);
      // Read a PDF fully before making the page, so a file that cannot be
      // converted leaves nothing half-made behind. Its pictures wait their turn.
      const pictures: File[] = [];
      let converted: unknown[] | null = null;
      if (pdf?.editable) {
        const { convertPdf } = await import("./pdf");
        converted = await convertPdf(
          await file.arrayBuffer(),
          async (f) => `picture:${pictures.push(f) - 1}`,
          (n, total) => setProgress(`Reading page ${n} of ${total}`)
        );
        setProgress("Saving…");
      }
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      const { id } = await api<{ id: string }>("/documents", "POST", { title });
      let content: unknown[];
      if (pdf) {
        const urls = await Promise.all(pictures.map((f) => uploadFile(id, f)));
        const text = JSON.parse(JSON.stringify(converted ?? []).replace(/"picture:(\d+)"/g, (_, n) => JSON.stringify(urls[+n]))) as unknown[];
        const original = pdf.editable && !pdf.keep ? null : await uploadFile(id, file);
        const view = original && { type: "pdf", props: { url: original, name: file.name, open: !pdf.editable } };
        content = [...(view ? [view] : []), ...text, { type: "paragraph" }];
      } else if (["md", "markdown", "txt", "html", "htm"].includes(ext)) {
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
      setPdfFile(null);
    } catch (err) {
      fail(err);
    }
    setProgress("");
    setImporting(false);
  }

  const named = greetingName(user);
  const hour = now?.getHours() ?? 0;
  const hello = hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  // Your own latest work first, then whatever the team touched last. Pages with
  // nothing in them stay in the list below but do not take up a card.
  const written = docs.filter((d) => d.title || d.snippet);
  const recent = [...written.filter((d) => d.updated_by === user.email), ...written.filter((d) => d.updated_by !== user.email)].slice(0, 3);
  const listed = docs.filter((d) => tab === "all" || sectionOf(d) === tab);
  const shown = all ? listed : listed.slice(0, 12);
  const place = (d: DocMeta) => folders.find((f) => f.id === d.folder_id)?.name ?? PLACE[sectionOf(d)];
  const when = (d: DocMeta) => formatDistanceToNow(new Date(d.updated_at), { addSuffix: true });

  return (
    <div className="td-home">
      <header className="td-hero">
        <div>
          <p>{now && format(now, "EEEE, d MMMM")}</p>
          <h1>{now && (named ? `${hello}, ${named}` : hello)}</h1>
        </div>
        <div className="td-row">
          <button className="td-btn" disabled={importing} onClick={() => input.current?.click()} title="PDF, Markdown, text and HTML can become pages. Other files are attached.">
            <Upload size={15} /> {importing ? "Importing…" : "Import"}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger className="td-btn td-primary">
              <Plus size={15} /> New document
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <PlaceItems onPick={(p) => createDoc({ team: p.scope === "team", folderId: p.folderId ?? undefined })} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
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
      </header>

      {pdfFile && (
        <PdfImport
          name={pdfFile.name}
          busy={importing}
          progress={progress}
          onClose={() => setPdfFile(null)}
          onChoose={(choice) => importFile(pdfFile, choice)}
        />
      )}

      <button className="td-find" onClick={openSearch}>
        <Search size={17} /> Search titles and text <kbd>⌘P</kbd>
      </button>

      {recent.length > 0 && (
        <>
          <h2 className="td-h">{recent[0].updated_by === user.email ? "Pick up where you left off" : "Recent from the team"}</h2>
          <div className="td-recent">
            {recent.map((d) => (
              <Link key={d.id} className="td-paper" href={`${base}/d/${d.id}`} prefetch={false}>
                <i>{d.icon ?? <FileText size={20} />}</i>
                <strong className="td-ellipsis">{d.title || "Untitled"}</strong>
                <p>{d.snippet}</p>
                <small className="td-ellipsis" suppressHydrationWarning>
                  {place(d)}, {when(d)}
                </small>
              </Link>
            ))}
          </div>
        </>
      )}

      <h2 className="td-h">Start from a template</h2>
      <div className="td-cards">
        {TEMPLATES.map((t) => (
          <button key={t.id} className="td-card" onClick={() => createDoc({ template: t.id })}>
            <i>{t.icon}</i>
            <strong>{t.name}</strong>
            <span>{t.hint}</span>
          </button>
        ))}
      </div>

      <div className="td-list-head">
        <h2 className="td-h">Documents</h2>
        <div className="td-tabs" role="group" aria-label="Show">
          {TABS.map(([key, label]) => (
            <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {shown.length ? (
        <ul className="td-list">
          {shown.map((d) => (
            <li key={d.id} className="td-folder">
              <Link href={`${base}/d/${d.id}`} prefetch={false}>
                <DocIcon icon={d.icon} />
                <strong className="td-ellipsis">{d.title || "Untitled"}</strong>
                <span className="td-ellipsis">{place(d)}</span>
                <span className="td-ellipsis" suppressHydrationWarning>
                  {when(d)}
                  {d.updated_by !== user.email && ` by ${nameFromEmail(d.updated_by)}`}
                </span>
              </Link>
              <DocMenu doc={d} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="td-empty">{EMPTY[tab]}</p>
      )}
      {listed.length > shown.length && (
        <button className="td-btn td-more" onClick={() => setAll(true)}>
          Show all {listed.length}
        </button>
      )}
    </div>
  );
}

function PdfImport({
  name,
  busy,
  progress,
  onClose,
  onChoose,
}: {
  name: string;
  busy: boolean;
  progress: string;
  onClose: () => void;
  onChoose: (c: PdfChoice) => void;
}) {
  const [keep, setKeep] = useState(true);
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="td-dialog td-import">
        <DialogTitle>Import a PDF</DialogTitle>
        <p className="td-ellipsis">{name}</p>
        <button className="td-choice" disabled={busy} onClick={() => onChoose({ editable: true, keep })}>
          <PencilLine size={19} />
          <strong>Turn it into an editable page</strong>
          <span>Headings, lists, tables and pictures become normal content you can change. Complex layouts may need tidying.</span>
        </button>
        <button className="td-choice" disabled={busy} onClick={() => onChoose({ editable: false, keep: true })}>
          <BookOpen size={19} />
          <strong>Keep it as a PDF</strong>
          <span>Shown on the page exactly as it is. You can make it editable later.</span>
        </button>
        <label className="td-row">
          <input type="checkbox" checked={keep} disabled={busy} onChange={(e) => setKeep(e.target.checked)} />
          When editable, also keep the original PDF at the top
        </label>
        <p role="status" className="td-note">
          {busy && (progress || "Uploading…")}
        </p>
      </DialogContent>
    </Dialog>
  );
}
