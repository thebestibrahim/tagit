"use client";

import { useState } from "react";
import type { DocMeta } from "@/lib/docs/shared";
import { api } from "./api";
import { DocIcon, fail, useDocs } from "./shell";

export function Trash({ initial }: { initial: DocMeta[] }) {
  const { refresh } = useDocs();
  const [docs, setDocs] = useState(initial);
  const [confirming, setConfirming] = useState<string | null>(null);

  const act = (id: string, call: Promise<unknown>) =>
    call.then(() => {
      setDocs((all) => all.filter((d) => d.id !== id));
      return refresh();
    }, fail);

  return (
    <div className="td-home">
      <h1 className="page-title">Trash</h1>
      <p className="page-desc">Documents you moved to the trash. Nobody else can open them while they are here.</p>
      <ul className="td-list td-trash">
        {docs.map((d) => (
          <li key={d.id}>
            <DocIcon icon={d.icon} />
            <strong className="td-ellipsis">{d.title || "Untitled"}</strong>
            <button className="td-btn" onClick={() => act(d.id, api(`/documents/${d.id}`, "POST", { action: "restore" }))}>
              Restore
            </button>
            <button
              className="td-btn td-danger"
              onBlur={() => setConfirming(null)}
              onClick={() => (confirming === d.id ? act(d.id, api(`/documents/${d.id}`, "DELETE")) : setConfirming(d.id))}
            >
              {confirming === d.id ? "Delete for good?" : "Delete"}
            </button>
          </li>
        ))}
      </ul>
      {!docs.length && <p className="td-hint">The trash is empty.</p>}
    </div>
  );
}
