"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, Pencil, Plus, Search } from "lucide-react";
import type { DocFolder, DocMeta } from "@/lib/docs/shared";
import { api } from "./api";
import { DocTable, sorted, SortSelect, type Sort } from "./doc-table";
import { FolderIcon, useFold } from "./folder-parts";
import { fail, FolderMenu, useDocs } from "./shell";

export function FolderPage({ id }: { id: string }) {
  const { base, docs, folders, createDoc, editFolder } = useDocs();
  const folder = folders.find((f) => f.id === id);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("edited");
  const [found, setFound] = useState<{ q: string; docs: DocMeta[] } | null>(null);
  const query = q.trim();

  useEffect(() => {
    if (!query) return;
    let live = true;
    const t = setTimeout(() => {
      api<{ docs: DocMeta[] }>(`/documents?folder=${id}&q=${encodeURIComponent(query)}`).then((r) => live && setFound({ q: query, docs: r.docs }), fail);
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [id, query]);

  if (!folder)
    return (
      <div className="td-home">
        <h1 className="page-title">Folder not found</h1>
        <p className="page-desc">It may have been removed. Its documents are still in your list.</p>
        <Link className="td-link" href={base || "/"}>
          Back to Home
        </Link>
      </div>
    );

  const inside = docs.filter((d) => d.folder_id === id);
  // Titles match as you type; words inside documents follow a moment later.
  const quick = inside.filter((d) => query.toLowerCase().split(/\s+/).every((w) => d.title.toLowerCase().includes(w)));
  const results = found?.q === query ? found.docs : quick;
  const settled = found?.q === query;

  return (
    <div className="td-home">
      <header className="td-hero">
        <div className="td-folder-head">
          <button aria-label="Change icon and colour" title="Change icon and colour" onClick={() => editFolder(folder)}>
            <FolderIcon {...folder} size={30} />
          </button>
          <div>
            <p>
              {folder.scope === "team" ? "Team" : "Private"}, {inside.length === 1 ? "1 document" : `${inside.length} documents`}
            </p>
            <h1>{folder.name}</h1>
          </div>
        </div>
        <div className="td-row">
          <button className="td-btn" onClick={() => editFolder(folder)}>
            <Pencil size={14} /> Edit
          </button>
          <button className="td-btn td-primary" onClick={() => createDoc({ folderId: id })}>
            <Plus size={15} /> New document
          </button>
          <FolderMenu folder={folder} />
        </div>
      </header>
      {inside.length > 0 ? (
        <>
          <div className="td-tools">
            <label className="td-filter">
              <Search size={16} />
              <input type="search" aria-label={`Search in ${folder.name}`} placeholder={`Search in ${folder.name}`} value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            {!query && <SortSelect value={sort} onChange={setSort} />}
          </div>
          {query ? (
            results.length ? (
              <DocTable docs={results} found />
            ) : (
              <p className="td-empty">{settled ? `Nothing in this folder matches “${query}”.` : "Searching…"}</p>
            )
          ) : (
            <DocTable docs={sorted(inside, sort)} inFolder />
          )}
        </>
      ) : (
        <p className="td-empty td-tools">This folder is empty. Start a document here, or use Move to on any document.</p>
      )}
    </div>
  );
}

/** The folders on the home page, as a section that folds away. */
export function FolderGrid() {
  const { base, docs, folders, newFolder } = useDocs();
  const [open, toggle] = useFold("home-folders", true);
  const card = (f: DocFolder) => {
    const n = docs.filter((d) => d.folder_id === f.id).length;
    return (
      <div key={f.id} className="td-folder-card" data-color={f.color ?? undefined}>
        <Link href={`${base}/f/${f.id}`} prefetch={false}>
          <FolderIcon {...f} size={20} />
          <span>
            <strong className="td-ellipsis">{f.name}</strong>
            <small>
              {f.scope === "team" ? "Team" : "Private"}, {n === 1 ? "1 document" : `${n} documents`}
            </small>
          </span>
        </Link>
        <FolderMenu folder={f} />
      </div>
    );
  };
  return (
    <section>
      <div className="td-list-head">
        <h2 className="td-h">
          <button className="td-fold" aria-expanded={open} onClick={toggle}>
            <ChevronDown size={16} className={open ? "td-chev" : "td-chev td-chev-shut"} /> Folders
          </button>
        </h2>
        <button className="td-btn" onClick={() => newFolder("private")}>
          <Plus size={14} /> New folder
        </button>
      </div>
      {open && (folders.length ? <div className="td-folder-grid">{folders.map(card)}</div> : <p className="td-empty">No folders yet. Make one to keep related documents together.</p>)}
    </section>
  );
}
