"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Check, ChevronRight, Copy, FileText, FolderInput, FolderPlus, Home as HomeIcon, Lock, LogOut, Menu, MoreHorizontal, Pencil, Plus, Search, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Wordmark } from "@/components/ui/Wordmark";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DocFolder, DocMeta, DocUser } from "@/lib/docs/shared";
import { api } from "./api";
import { usePlaceName } from "./doc-table";
import { FolderIcon, LookPicker, useFold, type Look } from "./folder-parts";
import { InstallApp } from "./install";
import { ThemeMenu } from "./theme";

type NewDoc = { template?: string; team?: boolean; folderId?: string; title?: string };
/** Where a document lives: a section, and maybe a folder inside it. */
export type Place = { scope: "private" | "team"; folderId: string | null };
type Ctx = {
  user: DocUser;
  base: string;
  docs: DocMeta[];
  folders: DocFolder[];
  refresh: () => Promise<void>;
  patchDoc: (id: string, patch: Partial<DocMeta>) => void;
  createDoc: (input?: NewDoc) => Promise<void>;
  moveDoc: (id: string, place: Place) => Promise<void>;
  duplicateDoc: (id: string) => Promise<void>;
  trashDoc: (id: string) => Promise<void>;
  openSearch: () => void;
  editFolder: (folder: DocFolder) => void;
  newFolder: (scope: Place["scope"], then?: (folderId: string) => void) => void;
  /** The open editor puts its save here, so actions never outrun typing. */
  onFlush: (save: (() => Promise<void>) | null) => void;
};

const DocsContext = createContext<Ctx | null>(null);
export const useDocs = () => useContext(DocsContext)!;

export const fail = (err: unknown) => void toast.error((err as Error).message);

export const sectionOf = (d: DocMeta) => (d.team_role ? "team" : d.role === "owner" ? "private" : "shared");

export function Shell({
  user,
  base,
  initialDocs,
  initialFolders,
  children,
}: {
  user: DocUser;
  base: string;
  initialDocs: DocMeta[];
  initialFolders: DocFolder[];
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const onHome = pathname === (base || "/") || pathname === "/docs";
  const [docs, setDocs] = useState(initialDocs);
  const [folders, setFolders] = useState(initialFolders);
  const [name, setName] = useState(user.name);
  const [navOpen, setNavOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [naming, setNaming] = useState<Naming | null>(null);
  const creating = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const data = await api<{ docs: DocMeta[]; folders: DocFolder[] }>("/documents");
      setDocs(data.docs);
      setFolders(data.folders);
    } catch (err) {
      fail(err);
    }
  }, []);

  const patchDoc = useCallback((id: string, patch: Partial<DocMeta>) => {
    setDocs((all) => all.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }, []);

  const createDoc = useCallback(
    async (input: NewDoc = {}) => {
      if (creating.current) return;
      creating.current = true;
      try {
        const { id } = await api<{ id: string }>("/documents", "POST", input);
        router.push(`${base}/d/${id}`);
        await refresh();
      } catch (err) {
        fail(err);
      }
      creating.current = false;
    },
    [base, refresh, router]
  );

  const flush = useRef<(() => Promise<void>) | null>(null);
  const onFlush = useCallback((save: (() => Promise<void>) | null) => {
    flush.current = save;
  }, []);

  const moveDoc = useCallback(
    async (id: string, place: Place) => {
      try {
        await api(`/documents/${id}`, "POST", { action: "move", ...place });
        await refresh();
        toast.success(place.scope === "team" ? "Moved. Everyone at Tagit can open it." : "Moved");
      } catch (err) {
        fail(err);
      }
    },
    [refresh]
  );

  const duplicateDoc = useCallback(
    async (id: string) => {
      try {
        await flush.current?.();
        const res = await api<{ id: string }>(`/documents/${id}`, "POST", { action: "duplicate" });
        await refresh();
        router.push(`${base}/d/${res.id}`);
      } catch (err) {
        fail(err);
      }
    },
    [base, refresh, router]
  );

  const trashDoc = useCallback(
    async (id: string) => {
      try {
        await flush.current?.();
        await api(`/documents/${id}`, "POST", { action: "trash" });
        if (window.location.pathname.endsWith(`/d/${id}`)) router.push(base || "/");
        await refresh();
        toast.success("Moved to the trash", {
          action: { label: "Undo", onClick: () => void api(`/documents/${id}`, "POST", { action: "restore" }).then(refresh, fail) },
        });
      } catch (err) {
        fail(err);
      }
    },
    [base, refresh, router]
  );

  const openSearch = useCallback(() => setSearching(true), []);
  const editFolder = useCallback((folder: DocFolder) => setNaming({ kind: "edit", folder }), []);
  const newFolder = useCallback((scope: Place["scope"], then?: (id: string) => void) => setNaming({ kind: "folder", scope, then }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "p" && !e.shiftKey) {
        e.preventDefault();
        setSearching((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ctx = useMemo(
    () => ({ user: { ...user, name }, base, docs, folders, refresh, patchDoc, createDoc, moveDoc, duplicateDoc, trashDoc, openSearch, newFolder, editFolder, onFlush }),
    [user, name, base, docs, folders, refresh, patchDoc, createDoc, moveDoc, duplicateDoc, trashDoc, openSearch, newFolder, editFolder, onFlush]
  );

  const tree = (scope: "private" | "team", title: string) => {
    const mine = docs.filter((d) => sectionOf(d) === scope);
    const own = folders.filter((f) => f.scope === scope);
    const ids = new Set(own.map((f) => f.id));
    return (
      <SideSection
        id={scope}
        title={title}
        actions={
          <>
            <button aria-label={`New folder in ${title}`} title="New folder" onClick={() => newFolder(scope)}>
              <FolderPlus size={14} />
            </button>
            <button aria-label={`New document in ${title}`} title="New document" onClick={() => createDoc({ team: scope === "team" })}>
              <Plus size={15} />
            </button>
          </>
        }
      >
        {own.map((f) => (
          <FolderRow key={f.id} folder={f} docs={mine.filter((d) => d.folder_id === f.id)} />
        ))}
        {mine.filter((d) => !d.folder_id || !ids.has(d.folder_id)).map((d) => <DocRow key={d.id} doc={d} />)}
        {!mine.length && !own.length && (
          <p className="td-hint">{scope === "team" ? "Documents everyone at Tagit can open." : "Only you can see what you write here."}</p>
        )}
      </SideSection>
    );
  };

  const shared = docs.filter((d) => sectionOf(d) === "shared");

  return (
    <DocsContext.Provider value={ctx}>
      <div className="td-shell">
        <button className="td-icon-btn td-nav-toggle" aria-label="Open menu" onClick={() => setNavOpen(true)}>
          <Menu size={18} />
        </button>
        {navOpen && <div className="td-scrim" onClick={() => setNavOpen(false)} />}
        <aside
          className={navOpen ? "td-side td-open" : "td-side"}
          onClick={(e) => (e.target as HTMLElement).closest("a") && setNavOpen(false)}
        >
          <div className="td-brand">
            <Link href={base || "/"} aria-label="Tagit Docs home">
              <Wordmark height={17} withIcon />
              <span>Docs</span>
            </Link>
            <button className="td-icon-btn td-nav-close" aria-label="Close menu" onClick={() => setNavOpen(false)}>
              <X size={16} />
            </button>
          </div>
          <Link
            href={base || "/"}
            className={onHome ? "td-side-item td-active" : "td-side-item"}
            aria-current={onHome ? "page" : undefined}
          >
            <HomeIcon size={15} /> Home
          </Link>
          <button className="td-side-item" onClick={() => setSearching(true)}>
            <Search size={15} /> Search <kbd>⌘P</kbd>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger className="td-side-item">
              <Plus size={15} /> New document
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-64">
              <PlaceItems onPick={(p) => createDoc({ team: p.scope === "team", folderId: p.folderId ?? undefined })} />
            </DropdownMenuContent>
          </DropdownMenu>
          <nav className="td-tree" aria-label="Documents">
            {tree("private", "Private")}
            {tree("team", "Team")}
            {shared.length > 0 && (
              <SideSection id="shared" title="Shared with me">
                {shared.map((d) => (
                  <DocRow key={d.id} doc={d} />
                ))}
              </SideSection>
            )}
          </nav>
          <div className="td-side-foot">
            <InstallApp base={base} />
            <ThemeMenu />
            <Link className={pathname.endsWith("/trash") ? "td-side-item td-active" : "td-side-item"} href={`${base}/trash`}>
              <Trash2 size={15} /> Trash
            </Link>
            <DropdownMenu>
              <DropdownMenuTrigger className="td-side-item">
                <span className="td-avatar">{name[0]?.toUpperCase()}</span>
                <span className="td-ellipsis">{name}</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" className="w-60">
                <p className="td-menu-note">{user.email}</p>
                <DropdownMenuItem onClick={() => setNaming({ kind: "me" })}>
                  <Pencil /> Change my name
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    api("/auth/signout", "POST").then(() => window.location.assign(`${base}/signin`), fail)
                  }
                >
                  <LogOut /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </aside>
        <main className="td-main">{children}</main>
      </div>
      {searching && <SearchDialog onClose={() => setSearching(false)} />}
      {naming && <NameDialog naming={naming} myName={name} onMyName={setName} onClose={() => setNaming(null)} />}
    </DocsContext.Provider>
  );
}

/** Menu items for choosing a place. Used to create in it and to move to it. */
export function PlaceItems({ current, onPick }: { current?: Place; onPick: (p: Place) => void }) {
  const { folders, newFolder } = useDocs();
  const section = (scope: Place["scope"], title: string, hint: string, Icon: typeof Lock) => {
    const row = (folderId: string | null, name: string, icon: React.ReactNode) => {
      const here = current?.scope === scope && current.folderId === folderId;
      return (
        <DropdownMenuItem key={folderId ?? scope} disabled={here} onClick={() => onPick({ scope, folderId })}>
          {icon}
          <span className="td-ellipsis">{name}</span>
          {here && <Check className="ml-auto" />}
        </DropdownMenuItem>
      );
    };
    return (
      <DropdownMenuGroup>
        <DropdownMenuLabel>{hint}</DropdownMenuLabel>
        {row(null, title, <Icon />)}
        {folders.filter((f) => f.scope === scope).map((f) => row(f.id, f.name, <FolderIcon {...f} />))}
        <DropdownMenuItem onClick={() => newFolder(scope, (folderId) => onPick({ scope, folderId }))}>
          <FolderPlus /> New folder…
        </DropdownMenuItem>
      </DropdownMenuGroup>
    );
  };
  return (
    <>
      {section("private", "Private", "Only you", Lock)}
      <DropdownMenuSeparator />
      {section("team", "Team", "Everyone at Tagit", Users)}
    </>
  );
}

export const placeOf = (d: Pick<DocMeta, "team_role" | "folder_id">): Place => ({
  scope: d.team_role ? "team" : "private",
  folderId: d.folder_id,
});

/** Move, duplicate, delete. Appears beside a document wherever it is listed. */
export function DocMenu({ doc }: { doc: DocMeta }) {
  const { moveDoc, duplicateDoc, trashDoc } = useDocs();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="td-icon-btn td-row-menu" aria-label={`Options for ${doc.title || "Untitled"}`}>
        <MoreHorizontal size={14} />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-52">
        {doc.role === "owner" && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <FolderInput /> Move to
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-60">
              <PlaceItems current={placeOf(doc)} onPick={(p) => moveDoc(doc.id, p)} />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        <DropdownMenuItem onClick={() => duplicateDoc(doc.id)}>
          <Copy /> Duplicate
        </DropdownMenuItem>
        {doc.role === "owner" && (
          <DropdownMenuItem variant="destructive" onClick={() => trashDoc(doc.id)}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function DocRow({ doc }: { doc: DocMeta }) {
  const { base } = useDocs();
  const active = usePathname().endsWith(`/d/${doc.id}`);
  return (
    <div className="td-folder">
      <Link
        href={`${base}/d/${doc.id}`}
        prefetch={false}
        className={active ? "td-side-item td-active" : "td-side-item"}
        aria-current={active ? "page" : undefined}
      >
        <DocIcon icon={doc.icon} />
        <span className="td-ellipsis">{doc.title || "Untitled"}</span>
      </Link>
      <DocMenu doc={doc} />
    </div>
  );
}

export function DocIcon({ icon }: { icon: string | null }) {
  return <span className="td-doc-icon">{icon ?? <FileText size={15} />}</span>;
}

/** Edit, add to, or remove a folder. */
export function FolderMenu({ folder }: { folder: DocFolder }) {
  const { user, createDoc, editFolder, refresh } = useDocs();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="td-icon-btn td-row-menu" aria-label={`Options for ${folder.name}`}>
        <MoreHorizontal size={14} />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <DropdownMenuItem onClick={() => createDoc({ folderId: folder.id })}>
          <Plus /> New document here
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => editFolder(folder)}>
          <Pencil /> Name, colour and icon
        </DropdownMenuItem>
        {folder.owner_email === user.email && (
          <DropdownMenuItem
            onClick={() =>
              api(`/folders?id=${folder.id}`, "DELETE").then(() => {
                toast.success("Folder removed. Its documents are still here.");
                return refresh();
              }, fail)
            }
          >
            <Trash2 /> Remove folder
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const SIDE_LIMIT = 12;

function FolderRow({ folder, docs }: { folder: DocFolder; docs: DocMeta[] }) {
  const { base } = useDocs();
  const pathname = usePathname();
  // Open around the page you are on, until you open or close it yourself.
  const [open, toggle] = useFold(folder.id, docs.some((d) => pathname.endsWith(d.id)));
  const active = pathname.endsWith(`/f/${folder.id}`);
  const href = `${base}/f/${folder.id}`;
  return (
    <div>
      <div className="td-folder">
        <button className="td-twist" aria-expanded={open} aria-label={`${open ? "Close" : "Open"} ${folder.name}`} onClick={toggle}>
          <ChevronRight size={14} className={open ? "td-chev td-chev-open" : "td-chev"} />
        </button>
        <Link href={href} prefetch={false} className={active ? "td-side-item td-active" : "td-side-item"} aria-current={active ? "page" : undefined}>
          <FolderIcon {...folder} size={15} />
          <span className="td-ellipsis">{folder.name}</span>
          <small>{docs.length || ""}</small>
        </Link>
        <FolderMenu folder={folder} />
      </div>
      {open && (
        <div className="td-nested">
          {docs.slice(0, SIDE_LIMIT).map((d) => (
            <DocRow key={d.id} doc={d} />
          ))}
          {docs.length > SIDE_LIMIT && (
            <Link href={href} prefetch={false} className="td-side-item td-all">
              Show all {docs.length}
            </Link>
          )}
          {!docs.length && <p className="td-hint">Empty folder</p>}
        </div>
      )}
    </div>
  );
}

function SideSection({ id, title, actions, children }: { id: string; title: string; actions?: React.ReactNode; children: React.ReactNode }) {
  const [open, toggle] = useFold(`section-${id}`, true);
  return (
    <section className="td-section">
      <div className="td-section-head">
        <h2>
          <button className="td-fold" aria-expanded={open} onClick={toggle}>
            {title} <ChevronRight size={12} className={open ? "td-chev td-chev-open" : "td-chev"} />
          </button>
        </h2>
        {actions}
      </div>
      {open && children}
    </section>
  );
}

type Naming = { kind: "folder"; scope: Place["scope"]; then?: (folderId: string) => void } | { kind: "edit"; folder: DocFolder } | { kind: "me" };

function NameDialog({
  naming,
  myName,
  onMyName,
  onClose,
}: {
  naming: Naming;
  myName: string;
  onMyName: (v: string) => void;
  onClose: () => void;
}) {
  const { refresh } = useDocs();
  const folder = naming.kind === "edit" ? naming.folder : null;
  const [value, setValue] = useState(naming.kind === "me" ? myName : folder?.name ?? "");
  const [scope, setScope] = useState<Place["scope"]>(naming.kind === "folder" ? naming.scope : "private");
  const [look, setLook] = useState<Look>({ icon: folder?.icon ?? null, color: folder?.color ?? null });
  const [busy, setBusy] = useState(false);
  const title = { folder: "New folder", edit: "Edit folder", me: "Your name" }[naming.kind];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (naming.kind === "me") {
        await api("/me", "PATCH", { name: value });
        onMyName(value.trim());
      } else if (naming.kind === "folder") {
        const { id } = await api<{ id: string }>("/folders", "POST", { name: value, scope, ...look });
        await refresh();
        naming.then?.(id);
      } else {
        await api("/folders", "PATCH", { id: naming.folder.id, name: value, ...look });
        await refresh();
      }
      onClose();
    } catch (err) {
      fail(err);
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="td-dialog">
        <DialogTitle>{title}</DialogTitle>
        <form onSubmit={submit} className="td-name">
          <div className="td-row">
            {naming.kind !== "me" && <FolderIcon {...look} size={22} />}
            <input className="td-input" aria-label={title} placeholder={naming.kind === "me" ? undefined : "Folder name"} autoFocus required maxLength={60} value={value} onChange={(e) => setValue(e.target.value)} />
            {naming.kind === "folder" && !naming.then && (
              <select className="td-input td-select" aria-label="Who can see it" value={scope} onChange={(e) => setScope(e.target.value as Place["scope"])}>
                <option value="private">Private</option>
                <option value="team">Team</option>
              </select>
            )}
            <button className="td-btn td-primary" disabled={busy || !value.trim()}>
              Save
            </button>
          </div>
          {naming.kind !== "me" && <LookPicker look={look} onChange={setLook} />}
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SearchDialog({ onClose }: { onClose: () => void }) {
  const { base, docs, folders } = useDocs();
  const place = usePlaceName();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; docs: DocMeta[] } | null>(null);
  const [index, setIndex] = useState(0);
  const query = q.trim();

  useEffect(() => {
    if (!query) return;
    let live = true;
    const t = setTimeout(() => {
      api<{ docs: DocMeta[] }>(`/documents?q=${encodeURIComponent(query)}`).then((r) => {
        if (live) {
          setFound({ q: query, docs: r.docs });
          setIndex(0);
        }
      }, fail);
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query]);

  const results = query ? found?.docs ?? [] : docs.slice(0, 8);
  const words = query.toLowerCase().split(/\s+/);
  const hits = query ? folders.filter((f) => words.every((w) => f.name.toLowerCase().includes(w))).slice(0, 5) : [];
  // Folders and documents share one list, so the arrow keys run through both.
  const total = hits.length + results.length;
  const go = (i: number) => {
    const path = i < hits.length ? `/f/${hits[i].id}` : results[i - hits.length] && `/d/${results[i - hits.length].id}`;
    if (!path) return;
    onClose();
    router.push(`${base}${path}`);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="td-dialog td-search" showCloseButton={false}>
        <DialogTitle className="sr-only">Search documents</DialogTitle>
        <input
          className="td-search-input"
          aria-label="Search documents"
          placeholder="Search titles, text and folders"
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => Math.max(0, Math.min(total - 1, i + (e.key === "ArrowDown" ? 1 : -1))));
            }
            if (e.key === "Enter") go(index);
          }}
        />
        <div className="td-results">
          {!query && results.length > 0 && <p className="td-hint">Recent</p>}
          {hits.map((f, i) => (
            <button key={f.id} className={i === index ? "td-result td-active" : "td-result"} onMouseMove={() => setIndex(i)} onClick={() => go(i)}>
              <FolderIcon {...f} />
              <span>
                <strong>{f.name}</strong>
                <small>{f.scope === "team" ? "Team folder" : "Private folder"}</small>
              </span>
            </button>
          ))}
          {results.map((d, n) => [d, n + hits.length] as const).map(([d, i]) => (
            <button key={d.id} className={i === index ? "td-result td-active" : "td-result"} onMouseMove={() => setIndex(i)} onClick={() => go(i)}>
              <DocIcon icon={d.icon} />
              <span>
                <strong>
                  {d.title || "Untitled"} <em>{place(d)}</em>
                </strong>
                {d.snippet && <small>{d.snippet}</small>}
              </span>
            </button>
          ))}
          {query && found?.q === query && !total && <p className="td-hint">Nothing matches “{query}”.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
