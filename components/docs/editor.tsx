"use client";

import "@blocknote/mantine/style.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PartialBlock } from "@blocknote/core";
import { BlockNoteView } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";
import { Copy, Download, FolderInput, History, Link2, MoreHorizontal, Printer, Share2, SmilePlus, Trash2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { nameFromEmail, type DocFull } from "@/lib/docs/shared";
import { api, ApiError, download, uploadFile } from "./api";
import { Reader, TABLES } from "./reader";
import { ShareDialog } from "./share-dialog";
import { fail, useDocs } from "./shell";

const ICONS = "📄 🔎 🗒️ ✨ 🤝 📐 📈 💡 🎯 🧭 🏷️ 💎 👜 ⌚ 👗 🧵 🔐 🛡️ 📦 🚚 💳 📣 🎨 🌍 🗓️ ✅ ⚠️ ❤️".split(" ");
const POLL_MS = 45_000;

type SaveState = "saved" | "dirty" | "saving" | "error";

export function Editor({ doc: initial }: { doc: DocFull }) {
  const { base, folders, patchDoc, refresh } = useDocs();
  const router = useRouter();
  const [doc, setDoc] = useState(initial);
  const [title, setTitleState] = useState(initial.title);
  const [icon, setIconState] = useState(initial.icon);
  const [state, setState] = useState<SaveState>("saved");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0); // bumped when a save fails for a passing reason
  const [conflict, setConflict] = useState<string | null>(null);
  const [panel, setPanel] = useState<"share" | "history" | null>(null);

  const id = initial.id;
  const canEdit = doc.role !== "view" && !doc.trashed_at;

  const editor = useCreateBlockNote({
    initialContent: initial.content.length ? (initial.content as PartialBlock[]) : undefined,
    tables: TABLES,
    uploadFile: (file: File) =>
      uploadFile(id, file).catch((err) => {
        fail(err);
        throw err;
      }),
  });

  // Saving reads from refs, so a save always sends what is on screen now.
  const meta = useRef({ title: initial.title, icon: initial.icon });
  const version = useRef(initial.version);
  const snapshot = useCallback(
    () => JSON.stringify({ ...meta.current, content: editor.document }),
    [editor]
  );
  const lastSaved = useRef("");
  useEffect(() => {
    lastSaved.current = snapshot();
  }, [snapshot]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef<Promise<void> | null>(null);
  const blocked = useRef(false); // an unresolved conflict pauses autosave
  const applying = useRef(false); // content set by us, not typed

  const save = useCallback(
    async (force = false): Promise<void> => {
      clearTimeout(timer.current);
      while (inFlight.current) await inFlight.current;
      const body = snapshot();
      if ((blocked.current && !force) || (body === lastSaved.current && !force)) {
        if (!blocked.current) setState("saved");
        return;
      }
      const run = async () => {
        setState("saving");
        try {
          const res = await api<{ version: number }>(`/documents/${id}`, "PUT", {
            ...JSON.parse(body),
            baseVersion: version.current,
            force,
          });
          version.current = res.version;
          lastSaved.current = body;
          blocked.current = false;
          setConflict(null);
          setState(snapshot() === body ? "saved" : "dirty");
          patchDoc(id, { ...meta.current, updated_at: new Date().toISOString() });
        } catch (err) {
          const e = err as ApiError;
          setState("error");
          if (e.status === 409) {
            blocked.current = true;
            setConflict(nameFromEmail(String(e.data.updated_by)));
          } else {
            setError(e.status === 401 ? "Signed out. Copy your latest changes, then sign in again." : e.message);
            if (e.status === 0 || e.status >= 500) setRetry((n) => n + 1);
          }
        }
      };
      inFlight.current = run().finally(() => (inFlight.current = null));
      await inFlight.current;
    },
    [id, patchDoc, snapshot]
  );

  useEffect(() => {
    if (!retry) return;
    const t = setTimeout(() => void save(), 8000);
    return () => clearTimeout(t);
  }, [retry, save]);

  const changed = useCallback(() => {
    if (applying.current || !canEdit) return;
    if (snapshot() === lastSaved.current) return;
    if (!inFlight.current) setState("dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 1200);
  }, [canEdit, save, snapshot]);

  const setMeta = (patch: Partial<typeof meta.current>) => {
    meta.current = { ...meta.current, ...patch };
    setTitleState(meta.current.title);
    setIconState(meta.current.icon);
    patchDoc(id, patch);
    changed();
  };

  /** Replace what is on screen with content that came from the server. */
  const show = useCallback(
    (next: { title: string; icon: string | null; content: unknown[] }) => {
      applying.current = true;
      editor.replaceBlocks(editor.document, next.content.length ? (next.content as PartialBlock[]) : [{ type: "paragraph" }]);
      meta.current = { title: next.title, icon: next.icon };
      setTitleState(next.title);
      setIconState(next.icon);
      setTimeout(() => (applying.current = false), 0);
    },
    [editor]
  );

  const pull = useCallback(
    async (discardMine = false) => {
      const { doc: latest } = await api<{ doc: DocFull }>(`/documents/${id}`);
      const clean = snapshot() === lastSaved.current && !inFlight.current;
      if (discardMine || (clean && latest.version > version.current)) {
        clearTimeout(timer.current);
        show(latest);
        version.current = latest.version;
        lastSaved.current = snapshot();
        blocked.current = false;
        setConflict(null);
        setState("saved");
      }
      setDoc(latest);
    },
    [id, show, snapshot]
  );

  // Pick up other people's edits while this page is idle.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") pull().catch(() => {});
    };
    const every = setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(every);
      document.removeEventListener("visibilitychange", check);
    };
  }, [pull]);

  // Leaving the page: save on the way out, and warn only if that has not finished.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (snapshot() === lastSaved.current) return;
      void save();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (snapshot() !== lastSaved.current) void save();
      clearTimeout(timer.current);
    };
  }, [save, snapshot]);

  async function act(body: Record<string, unknown>) {
    const res = await api<{ doc: DocFull }>(`/documents/${id}`, "POST", body);
    setDoc((d) => ({ ...d, ...res.doc, content: d.content }));
    await refresh();
    return res;
  }

  const link = () => `${window.location.origin}${base}/d/${id}`;
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success("Link copied"), fail);
  const places = folders.filter((f) => f.scope === (doc.team_role ? "team" : "private"));

  return (
    <>
      <div className="td-bar">
        <span className="td-status" role="status">
          {!canEdit
            ? doc.trashed_at
              ? "In the trash"
              : "View only"
            : state === "error"
              ? conflict
                ? "Not saved"
                : error
              : { saved: "Saved", dirty: "Editing", saving: "Saving…" }[state]}
        </span>
        <button className="td-btn" onClick={() => setPanel("share")}>
          <Share2 size={14} /> Share
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger className="td-icon-btn" aria-label="Document options">
            <MoreHorizontal size={17} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => copy(link())}>
              <Link2 /> Copy team link
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={async () => {
                try {
                  await save();
                  const res = await api<{ id: string }>(`/documents/${id}`, "POST", { action: "duplicate" });
                  await refresh();
                  router.push(`${base}/d/${res.id}`);
                } catch (err) {
                  fail(err);
                }
              }}
            >
              <Copy /> Duplicate
            </DropdownMenuItem>
            {doc.role === "owner" && (places.length > 0 || doc.folder_id) && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <FolderInput /> Move to folder
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-52">
                  {places.map((f) => (
                    <DropdownMenuItem key={f.id} disabled={f.id === doc.folder_id} onClick={() => act({ action: "move", folderId: f.id }).catch(fail)}>
                      {f.name}
                    </DropdownMenuItem>
                  ))}
                  {doc.folder_id && (
                    <DropdownMenuItem onClick={() => act({ action: "move", folderId: null }).catch(fail)}>No folder</DropdownMenuItem>
                  )}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            {canEdit && (
              <DropdownMenuItem onClick={() => setPanel("history")}>
                <History /> Version history
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={async () => download(`${title || "Untitled"}.md`, `# ${title}\n\n${await editor.blocksToMarkdownLossy(editor.document)}`)}
            >
              <Download /> Download as Markdown
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTimeout(() => window.print(), 200)}>
              <Printer /> Print or save as PDF
            </DropdownMenuItem>
            {doc.role === "owner" && !doc.trashed_at && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={async () => {
                    try {
                      await save();
                      await act({ action: "trash" });
                      toast.success("Moved to the trash");
                      router.push(base || "/");
                    } catch (err) {
                      fail(err);
                    }
                  }}
                >
                  <Trash2 /> Move to trash
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {conflict && (
        <div className="td-conflict" role="alert">
          <p>
            <strong>{conflict} saved a newer version while you were writing.</strong> Your latest changes are not saved yet. If you keep yours, theirs stays in
            version history.
          </p>
          <button className="td-btn" onClick={() => pull(true).catch(fail)}>
            Load theirs
          </button>
          <button className="td-btn td-primary" onClick={() => save(true)}>
            Keep mine
          </button>
        </div>
      )}

      <article className="td-page">
        {canEdit ? (
          <DropdownMenu>
            <DropdownMenuTrigger className={icon ? "td-icon-set" : "td-icon-add"} aria-label={icon ? "Change icon" : "Add icon"}>
              {icon ?? (
                <>
                  <SmilePlus size={15} /> Add icon
                </>
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent className="td-icons">
              {ICONS.map((i) => (
                <DropdownMenuItem key={i} aria-label={i} onClick={() => setMeta({ icon: i })}>
                  {i}
                </DropdownMenuItem>
              ))}
              {icon && (
                <DropdownMenuItem className="td-icons-none" onClick={() => setMeta({ icon: null })}>
                  Remove icon
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          icon && <div className="td-icon-static">{icon}</div>
        )}
        {canEdit ? (
          <textarea
            className="td-title"
            aria-label="Title"
            placeholder="Untitled"
            rows={1}
            maxLength={300}
            autoFocus={!initial.title}
            value={title}
            onChange={(e) => setMeta({ title: e.target.value.replace(/\n/g, " ") })}
            onKeyDown={(e) => {
              if (e.key === "Enter" || (e.key === "ArrowDown" && e.currentTarget.selectionStart === title.length)) {
                e.preventDefault();
                editor.focus();
              }
            }}
          />
        ) : (
          <h1 className="td-title">{title || "Untitled"}</h1>
        )}
        <BlockNoteView editor={editor} editable={canEdit} onChange={changed} theme="light" />
      </article>

      {panel === "share" && <ShareDialog doc={doc} act={act} copy={copy} link={link()} onClose={() => setPanel(null)} />}
      {panel === "history" && (
        <HistoryDialog
          id={id}
          onClose={() => setPanel(null)}
          onRestore={async (v) => {
            await save();
            show({ title: v.title, icon: meta.current.icon, content: v.content });
            setPanel(null);
            await save(true); // forced, so today's text is kept in history first
            toast.success("Version restored");
          }}
        />
      )}
    </>
  );
}

type Version = { id: string; title: string; content: unknown[] };

function HistoryDialog({ id, onClose, onRestore }: { id: string; onClose: () => void; onRestore: (v: Version) => void }) {
  const [list, setList] = useState<{ id: string; saved_by: string; created_at: string }[] | null>(null);
  const [open, setOpen] = useState<Version | null>(null);

  useEffect(() => {
    api<{ versions: NonNullable<typeof list> }>(`/documents/${id}/versions`).then((r) => setList(r.versions), fail);
  }, [id]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="td-dialog td-history">
        <DialogTitle>Version history</DialogTitle>
        {list?.length === 0 && <p className="td-hint">No earlier versions yet. A copy is kept about every 10 minutes while you write.</p>}
        {!!list?.length && (
          <div className="td-history-grid">
            <div className="td-history-list">
              {list.map((v) => (
                <button
                  key={v.id}
                  className={open?.id === v.id ? "td-result td-active" : "td-result"}
                  onClick={() => api<{ version: Version }>(`/documents/${id}/versions?v=${v.id}`).then((r) => setOpen(r.version), fail)}
                >
                  <span>
                    <strong>{formatDistanceToNow(new Date(v.created_at), { addSuffix: true })}</strong>
                    <small>{nameFromEmail(v.saved_by)}</small>
                  </span>
                </button>
              ))}
            </div>
            <div className="td-history-view">
              {open ? (
                <>
                  <button className="td-btn td-primary" onClick={() => onRestore(open)}>
                    Restore this version
                  </button>
                  <h3>{open.title || "Untitled"}</h3>
                  <Reader key={open.id} content={open.content} />
                </>
              ) : (
                <p className="td-hint">Pick a version to read it.</p>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
