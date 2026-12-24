"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, MessageSquarePlus, MoreHorizontal, RotateCcw, Trash2, X } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { nameFromEmail, type DocFull } from "@/lib/docs/shared";
import type { DocComment } from "@/lib/docs/comments";
import { api } from "./api";
import { fail, useDocs } from "./shell";

export type Anchor = { blockId: string; quote: string };
type Posted = { comment: DocComment; failed: number; noAccess: string[] };

/** The selected words and the block they are in, or null. */
export function selectedAnchor(): Anchor | null {
  const sel = window.getSelection();
  if (!sel?.rangeCount || sel.isCollapsed) return null;
  const start = sel.getRangeAt(0).startContainer;
  const el = start instanceof Element ? start : start.parentElement;
  const block = el?.closest<HTMLElement>(".td-page .bn-editor [data-id]");
  const quote = sel.toString().split("\n")[0].trim().slice(0, 300);
  return block?.dataset.id && quote ? { blockId: block.dataset.id, quote } : null;
}

/** Finds a comment's words on the page. Null once they have been edited away. */
function findRange(c: DocComment): Range | null {
  if (!c.block_id || !c.quote) return null;
  const block = document.querySelector(`.td-page .bn-editor [data-id="${CSS.escape(c.block_id)}"]`);
  if (!block) return null;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const nodes: { node: Text; at: number }[] = [];
  let text = "";
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    nodes.push({ node, at: text.length });
    text += node.data;
  }
  const from = text.indexOf(c.quote);
  if (from < 0) return null;
  const point = (i: number) => {
    const n = nodes.findLast((x) => x.at < i || (i === 0 && x.at === 0))!;
    return [n.node, i - n.at] as const;
  };
  const range = document.createRange();
  range.setStart(...point(from));
  range.setEnd(...point(from + c.quote.length));
  return range;
}

const highlights = () => ("highlights" in CSS ? CSS.highlights : null);

export function useComments(docId: string) {
  const [comments, setComments] = useState<DocComment[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState<Anchor | null>(null);

  const load = useCallback(
    () => api<{ comments: DocComment[] }>(`/documents/${docId}/comments`).then((r) => setComments(r.comments)),
    [docId]
  );

  const threads = useMemo(() => comments.filter((c) => !c.parent_id), [comments]);
  const openThreads = useMemo(() => threads.filter((c) => !c.resolved_at), [threads]);

  // Marks are drawn over the text, never written into the document.
  const paint = useCallback(() => {
    const h = highlights();
    if (!h) return;
    const ranges = openThreads.map((c) => ({ id: c.id, range: findRange(c) }));
    const all = ranges.flatMap((r) => (r.range ? [r.range] : []));
    const on = ranges.find((r) => r.id === active)?.range;
    h.set("td-comment", new Highlight(...all));
    h.set("td-comment-active", new Highlight(...(on ? [on] : [])));
  }, [openThreads, active]);

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("comment");
    load().then(
      () => {
        if (wanted) {
          setOpen(true);
          setActive(wanted);
        }
      },
      () => {}
    );
    const every = setInterval(() => document.visibilityState === "visible" && load().catch(() => {}), 45_000);
    return () => clearInterval(every);
  }, [load]);

  // The editor redraws text as people type, so repaint after it settles.
  useEffect(() => {
    let t = setTimeout(paint, 0);
    const watch = new MutationObserver(() => {
      clearTimeout(t);
      t = setTimeout(paint, 120);
    });
    const page = document.querySelector(".td-page");
    if (page) watch.observe(page, { childList: true, subtree: true, characterData: true });
    return () => {
      clearTimeout(t);
      watch.disconnect();
    };
  }, [paint]);

  // Clear the marks on leaving only, so they do not blink between repaints.
  useEffect(
    () => () => {
      highlights()?.delete("td-comment");
      highlights()?.delete("td-comment-active");
    },
    []
  );

  const focus = useCallback(
    (id: string | null) => {
      setActive(id);
      const c = threads.find((t) => t.id === id);
      const range = c && findRange(c);
      (range?.startContainer.parentElement ?? null)?.scrollIntoView({ block: "center", behavior: "smooth" });
    },
    [threads]
  );

  /** Opens the conversation under a click on marked text. */
  const onPageClick = (e: React.MouseEvent) => {
    if (!window.getSelection()?.isCollapsed) return;
    const hit = openThreads.find((c) =>
      [...(findRange(c)?.getClientRects() ?? [])].some(
        (r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
      )
    );
    if (hit) {
      setOpen(true);
      setActive(hit.id);
    }
  };

  const start = (anchor: Anchor | null) => {
    setDraft(anchor);
    setActive(null);
    setOpen(true);
  };

  return { comments, threads, openThreads, open, setOpen, active, focus, draft, setDraft, start, load, onPageClick };
}

type Comments = ReturnType<typeof useComments>;

export function CommentsPanel({ doc, c }: { doc: DocFull; c: Comments }) {
  const [resolved, setResolved] = useState(false);
  const { user } = useDocs();
  const done = c.threads.length - c.openThreads.length;
  // A conversation opened from an email link shows even if it was resolved.
  const list = resolved ? c.threads.filter((t) => t.resolved_at) : c.threads.filter((t) => !t.resolved_at || t.id === c.active);
  const names = useMemo(
    () => [...new Set([doc.owner_email, ...doc.members.map((m) => m.email), ...c.comments.map((x) => x.author.email)])].filter((e) => e !== user.email),
    [doc, c.comments, user.email]
  );

  async function post(body: string, extra: Record<string, unknown>) {
    const r = await api<Posted>(`/documents/${doc.id}/comments`, "POST", { body, ...extra });
    if (r.noAccess.length)
      toast.warning(`${r.noAccess.map(nameFromEmail).join(", ")} can’t open this document, so no email was sent. Share it with them first.`);
    if (r.failed) toast.warning("Your comment is saved, but an email notification did not send.");
    await c.load();
    return r.comment;
  }

  return (
    <aside className="td-comments" aria-label="Comments">
      <header>
        <h2>Comments</h2>
        {(done > 0 || resolved) && (
          <button className="td-link" onClick={() => setResolved(!resolved)}>
            {resolved ? "Show open" : `Resolved (${done})`}
          </button>
        )}
        <button className="td-icon-btn" aria-label="Close comments" onClick={() => c.setOpen(false)}>
          <X size={16} />
        </button>
      </header>

      {!resolved && (
        <div className="td-new-comment">
          {c.draft && (
            <blockquote>
              <span>{c.draft.quote}</span>
              <button aria-label="Comment on the whole page instead" onClick={() => c.setDraft(null)}>
                <X size={13} />
              </button>
            </blockquote>
          )}
          <Composer
            key={c.draft ? `${c.draft.blockId}:${c.draft.quote}` : "page"}
            names={names}
            autoFocus={!!c.draft}
            label="New comment"
            placeholder={c.draft ? "Comment on this text" : "Comment on this page"}
            onSend={async (body) => {
              const made = await post(body, c.draft ?? {});
              c.setDraft(null);
              c.focus(made.id);
            }}
          />
        </div>
      )}

      <div className="td-threads">
        {list.map((t) => (
          <Thread key={t.id} root={t} doc={doc} c={c} names={names} post={post} />
        ))}
        {!list.length && (
          <p className="td-hint">
            {resolved ? "No resolved comments." : "No comments yet. Select some text and choose Comment, or write about the whole page above."}
          </p>
        )}
      </div>
    </aside>
  );
}

function Thread({
  root,
  doc,
  c,
  names,
  post,
}: {
  root: DocComment;
  doc: DocFull;
  c: Comments;
  names: string[];
  post: (body: string, extra: Record<string, unknown>) => Promise<unknown>;
}) {
  const { user } = useDocs();
  const active = c.active === root.id;
  const ref = useRef<HTMLElement>(null);
  const replies = c.comments.filter((x) => x.parent_id === root.id);

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  const url = `/documents/${doc.id}/comments`;
  return (
    <section ref={ref} className={active ? "td-thread td-on" : "td-thread"} onClick={() => !active && c.focus(root.id)}>
      {root.quote && <blockquote>{root.quote}</blockquote>}
      {[root, ...replies].map((m) => (
        <article key={m.id}>
          <div className="td-row">
            <span className="td-avatar">{m.author.name[0]?.toUpperCase()}</span>
            <strong className="td-ellipsis">{m.author.name}</strong>
            <time dateTime={m.created_at}>{formatDistanceToNow(new Date(m.created_at), { addSuffix: true })}</time>
            {m === root && (
              <button
                className="td-icon-btn"
                aria-label={root.resolved_at ? "Reopen" : "Resolve"}
                title={root.resolved_at ? "Reopen" : "Resolve"}
                onClick={(e) => {
                  e.stopPropagation();
                  api(url, "PATCH", { id: root.id, resolved: !root.resolved_at }).then(() => {
                    c.focus(null);
                    return c.load();
                  }, fail);
                }}
              >
                {root.resolved_at ? <RotateCcw size={14} /> : <Check size={15} />}
              </button>
            )}
            {(m.author.email === user.email || doc.role === "owner") && (
              <DropdownMenu>
                <DropdownMenuTrigger className="td-icon-btn" aria-label="Comment options">
                  <MoreHorizontal size={14} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem variant="destructive" onClick={() => api(`${url}?id=${m.id}`, "DELETE").then(c.load).catch(fail)}>
                    <Trash2 /> {m === root && replies.length ? "Delete conversation" : "Delete comment"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
          <p>{m.body}</p>
        </article>
      ))}
      {active && <Composer names={names} label="Reply" placeholder="Reply" onSend={(body) => post(body, { parentId: root.id })} />}
    </section>
  );
}

function Composer({
  names,
  label,
  placeholder,
  autoFocus,
  onSend,
}: {
  names: string[];
  label: string;
  placeholder: string;
  autoFocus?: boolean;
  onSend: (body: string) => Promise<unknown>;
}) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const typing = value.match(/(?:^|\s)@([a-z0-9._-]*)$/i)?.[1].toLowerCase();
  const matches = typing === undefined ? [] : names.filter((e) => e.startsWith(typing) && e.split("@")[0] !== typing).slice(0, 5);

  const pick = (email: string) => {
    setValue((v) => v.replace(/@[a-z0-9._-]*$/i, `@${email.split("@")[0]} `));
    ref.current?.focus();
  };
  const send = async () => {
    if (!value.trim() || busy) return;
    setBusy(true);
    try {
      await onSend(value);
      setValue("");
    } catch (err) {
      fail(err);
    }
    setBusy(false);
  };

  return (
    <form
      className="td-composer"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <textarea
        ref={ref}
        aria-label={label}
        placeholder={`${placeholder}. Use @ to mention someone.`}
        autoFocus={autoFocus}
        maxLength={4000}
        rows={2}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (matches.length && (e.key === "Tab" || (e.key === "Enter" && !e.metaKey && !e.ctrlKey))) {
            e.preventDefault();
            pick(matches[0]);
          } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void send();
          }
        }}
      />
      {matches.length > 0 && (
        <div className="td-mentions">
          {matches.map((email) => (
            <button type="button" key={email} onClick={() => pick(email)}>
              <strong>{nameFromEmail(email)}</strong> <small>{email}</small>
            </button>
          ))}
        </div>
      )}
      {value.trim() && (
        <button className="td-btn td-primary" disabled={busy}>
          {busy ? "Sending…" : label === "Reply" ? "Reply" : "Comment"}
        </button>
      )}
    </form>
  );
}

/** For people who can only read: a Comment button above whatever they select. */
export function SelectToComment({ onPick }: { onPick: (a: Anchor) => void }) {
  const [at, setAt] = useState<{ anchor: Anchor; x: number; y: number } | null>(null);
  useEffect(() => {
    const update = () => {
      const anchor = selectedAnchor();
      const r = anchor && window.getSelection()!.getRangeAt(0).getBoundingClientRect();
      setAt(r ? { anchor: anchor!, x: r.left + r.width / 2, y: r.top } : null);
    };
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, []);
  if (!at) return null;
  return (
    <button
      className="td-btn td-float"
      style={{ left: at.x, top: at.y }}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        onPick(at.anchor);
        window.getSelection()?.removeAllRanges();
      }}
    >
      <MessageSquarePlus size={14} /> Comment
    </button>
  );
}
