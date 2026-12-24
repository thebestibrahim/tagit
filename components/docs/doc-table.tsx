"use client";

import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { nameFromEmail, type DocMeta } from "@/lib/docs/shared";
import { DocIcon, DocMenu, sectionOf, useDocs } from "./shell";

const PLACE = { private: "Private", team: "Team", shared: "Shared with me" };
export const usePlaceName = () => {
  const { folders } = useDocs();
  return (d: DocMeta) => folders.find((f) => f.id === d.folder_id)?.name ?? PLACE[sectionOf(d)];
};

export type Sort = "edited" | "name";
export const sorted = (docs: DocMeta[], by: Sort) =>
  by === "edited" ? docs : [...docs].sort((a, b) => (a.title || "Untitled").localeCompare(b.title || "Untitled", undefined, { numeric: true, sensitivity: "base" }));

export function SortSelect({ value, onChange }: { value: Sort; onChange: (s: Sort) => void }) {
  return (
    <select className="td-input td-select" aria-label="Sort by" value={value} onChange={(e) => onChange(e.target.value as Sort)}>
      <option value="edited">Last edited</option>
      <option value="name">Name</option>
    </select>
  );
}

/** Documents as rows. The middle column is the place, the matching words while searching, or empty inside a folder. */
export function DocTable({ docs, found = false, inFolder = false }: { docs: DocMeta[]; found?: boolean; inFolder?: boolean }) {
  const { base, user } = useDocs();
  const place = usePlaceName();
  return (
    <ul className="td-list">
      {docs.map((d) => (
        <li key={d.id} className="td-folder">
          <Link href={`${base}/d/${d.id}`} prefetch={false} className={found ? "td-found" : undefined}>
            <DocIcon icon={d.icon} />
            <strong className="td-ellipsis">{d.title || "Untitled"}</strong>
            <span className="td-ellipsis">{found ? d.snippet : !inFolder && place(d)}</span>
            <span className="td-ellipsis" suppressHydrationWarning>
              {formatDistanceToNow(new Date(d.updated_at), { addSuffix: true })}
              {d.updated_by !== user.email && ` by ${nameFromEmail(d.updated_by)}`}
            </span>
          </Link>
          <DocMenu doc={d} />
        </li>
      ))}
    </ul>
  );
}
