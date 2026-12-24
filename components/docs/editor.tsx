"use client";

import "@blocknote/mantine/style.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { filterSuggestionItems } from "@blocknote/core/extensions";
import { BlockNoteView } from "@blocknote/mantine";
import {
  FormattingToolbar,
  FormattingToolbarController,
  getFormattingToolbarItems,
  SuggestionMenuController,
  useComponentsContext,
  useCreateBlockNote,
} from "@blocknote/react";
import { ChevronDown, Copy, Download, Folder, History, Link2, ListCollapse, ListTree, Lock, MessageSquare, MessageSquarePlus, MoreHorizontal, Printer, Share2, SmilePlus, Trash2, Users } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { contentText, nameFromEmail, type DocFull } from "@/lib/docs/shared";
import { TEMPLATES } from "@/lib/docs/templates";
import { api, ApiError, download, uploadFile } from "./api";
import { CommentsPanel, selectedAnchor, SelectToComment, useComments, type Anchor } from "./comments";
import { FoldButton, foldAll } from "./fold";
import { pasteHandler } from "./paste";
import { prepare, schema, slashItems, type DocsBlock } from "./pdf-block";
import { Reader, TABLES } from "./reader";
import { ShareDialog } from "./share-dialog";
import { fail, PlaceItems, placeOf, useDocs } from "./shell";
import { useDocsTheme } from "./theme";

const ICONS = "📄 🔎 🗒️ ✨ 🤝 📐 📈 💡 🎯 🧭 🏷️ 💎 👜 ⌚ 👗 🧵 🔐 🛡️ 📦 🚚 💳 📣 🎨 🌍 🗓️ ✅ ⚠️ ❤️".split(" ");
const POLL_MS = 45_000;

const isBlank = (blocks: { type: string }[]) => blocks.every((b) => b.type === "paragraph") && !contentText(blocks);

type SaveState = "saved" | "dirty" | "saving" | "error";

export function Editor({ doc: initial }: { doc: DocFull }) {
  const { base, docs, folders, patchDoc, refresh, moveDoc, duplicateDoc, trashDoc, onFlush } = useDocs();
  const [own, setDoc] = useState(initial);
  // The sidebar can move this document too, so its place comes from the list.
  const listed = docs.find((d) => d.id === initial.id);
  const doc = listed ? { ...own, team_role: listed.team_role, folder_id: listed.folder_id } : own;
  const [blank, setBlank] = useState(() => isBlank(initial.content as { type: string }[]));
  const comments = useComments(initial.id);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const [title, setTitleState] = useState(initial.title);
  const [icon, setIconState] = useState(initial.icon);
  const [state, setState] = useState<SaveState>("saved");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0); // bumped when a save fails for a passing reason
  const [conflict, setConflict] = useState<string | null>(null);
  const [panel, setPanel] = useState<"share" | "history" | null>(null);

  const id = initial.id;
  const canEdit = doc.role !== "view" && !doc.trashed_at;

  const theme = useDocsTheme();
  const editor = useCreateBlockNote({
    schema,
    initialContent: prepare(initial.content),
    tables: TABLES,
    pasteHandler,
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

  useEffect(() => {
    onFlush(() => save());
    return () => onFlush(null);
  }, [onFlush, save]);

  // Browsers without field-sizing need the title's height set by hand.
  useEffect(() => {
    const el = titleRef.current;
    if (!el || CSS.supports("field-sizing", "content")) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [title]);

  const changed = useCallback(() => {
    setBlank(isBlank(editor.document));
    if (applying.current || !canEdit) return;
    if (snapshot() === lastSaved.current) return;
    if (!inFlight.current) setState("dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 1200);
  }, [canEdit, editor, save, snapshot]);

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
      editor.replaceBlocks(editor.document, prepare(next.content) ?? ([{ type: "paragraph" }] as DocsBlock[]));
      meta.current = { title: next.title, icon: next.icon };
      setTitleState(next.title);
      setIconState(next.icon);
      setBlank(isBlank(next.content as { type: string }[]));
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

  function applyTemplate(t: (typeof TEMPLATES)[number]) {
    show({ title: meta.current.title || t.title, icon: meta.current.icon ?? t.icon, content: t.content });
    patchDoc(id, meta.current);
    void save();
    titleRef.current?.focus();
  }

  const link = () => `${window.location.origin}${base}/d/${id}`;
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success("Link copied"), fail);
  const place = placeOf(doc);
  const placeName = folders.find((f) => f.id === doc.folder_id)?.name ?? (doc.team_role ? "Team" : "Private");
  const PlaceIcon = doc.folder_id ? Folder : doc.team_role ? Users : Lock;

  return (
    <>
      <div className="td-bar">
        {doc.role === "owner" && !doc.trashed_at && (
          <DropdownMenu>
            <DropdownMenuTrigger className="td-place" aria-label={`In ${placeName}. Move document`}>
              <PlaceIcon size={14} />
              <span className="td-ellipsis">{placeName}</span>
              <ChevronDown size={13} />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-64">
              <PlaceItems current={place} onPick={(p) => moveDoc(id, p)} />
            </DropdownMenuContent>
          </DropdownMenu>
        )}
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
        <button
          className="td-btn"
          aria-expanded={comments.open}
          aria-label={`Comments, ${comments.openThreads.length} open`}
          onClick={() => comments.setOpen(!comments.open)}
        >
          <MessageSquare size={14} /> {comments.openThreads.length || ""}
        </button>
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
            <DropdownMenuItem onClick={() => duplicateDoc(id)}>
              <Copy /> Duplicate
            </DropdownMenuItem>
            {canEdit && (
              <DropdownMenuItem onClick={() => setPanel("history")}>
                <History /> Version history
              </DropdownMenuItem>
            )}
            {canEdit && (
              <>
                <DropdownMenuItem onClick={() => foldAll(editor, true)}>
                  <ListCollapse /> Make sections collapsible
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => foldAll(editor, false)}>
                  <ListTree /> Make sections plain again
                </DropdownMenuItem>
              </>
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
                <DropdownMenuItem variant="destructive" onClick={() => trashDoc(id)}>
                  <Trash2 /> Delete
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

      <article className="td-page" onClick={comments.onPageClick}>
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
            ref={titleRef}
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
        <BlockNoteView editor={editor} editable={canEdit} onChange={changed} theme={theme} formattingToolbar={false} slashMenu={false}>
          <SuggestionMenuController triggerCharacter="/" getItems={async (q) => filterSuggestionItems(slashItems(editor), q)} />
          <FormattingToolbarController
            formattingToolbar={() => (
              <FormattingToolbar>
                {getFormattingToolbarItems()}
                <FoldButton key="fold" />
                <CommentButton key="comment" onPick={comments.start} />
              </FormattingToolbar>
            )}
          />
        </BlockNoteView>
        {canEdit && blank && (
          <section className="td-suggest" aria-label="Templates">
            <h2>Or start from a template</h2>
            <div>
              {TEMPLATES.map((t) => (
                <button key={t.id} title={t.hint} onClick={() => applyTemplate(t)}>
                  <i>{t.icon}</i> {t.name}
                </button>
              ))}
            </div>
          </section>
        )}
      </article>

      {!canEdit && !doc.trashed_at && <SelectToComment onPick={comments.start} />}
      {comments.open && <CommentsPanel doc={doc} c={comments} />}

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

function CommentButton({ onPick }: { onPick: (a: Anchor) => void }) {
  const Components = useComponentsContext()!;
  return (
    <Components.FormattingToolbar.Button
      label="Comment"
      mainTooltip="Comment"
      icon={<MessageSquarePlus size={16} />}
      onClick={() => {
        const anchor = selectedAnchor();
        if (anchor) onPick(anchor);
      }}
    />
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
