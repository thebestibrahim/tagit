// Shared by the docs client and server. Nothing secret in here.

export type DocRole = "owner" | "edit" | "view";
export type TeamRole = "view" | "edit" | null;

export type DocMeta = {
  id: string;
  title: string;
  icon: string | null;
  owner_email: string;
  team_role: TeamRole;
  folder_id: string | null;
  role: DocRole;
  updated_at: string;
  updated_by: string;
  trashed_at: string | null;
  snippet: string | null;
};

export const FOLDER_COLORS = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"] as const;
export type FolderColor = (typeof FOLDER_COLORS)[number];
export type DocFolder = {
  id: string;
  name: string;
  scope: "private" | "team";
  owner_email: string;
  icon: string | null;
  color: FolderColor | null;
};
export type DocMember = { email: string; role: "view" | "edit" };
export type DocUser = { email: string; name: string };

export type DocFull = DocMeta & {
  content: unknown[];
  version: number;
  share_token: string | null;
  members: DocMember[];
};

export const DOCS_DOMAIN = "tagitlux.com";
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Lowercased address if it is a real @tagitlux.com mailbox, otherwise null. */
export function teamEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  if (email.length > 120) return null;
  return /^[a-z0-9][a-z0-9._-]*@tagitlux\.com$/.test(email) ? email : null;
}

/** docs.tagitlux.com (or docs-staging.) serves the tool at its root. */
export function isDocsHost(host: string): boolean {
  return host === `docs.${DOCS_DOMAIN}` || host === `docs-staging.${DOCS_DOMAIN}`;
}

/** daniel.ade@… becomes "Daniel Ade" until they set their own name. */
export function nameFromEmail(email: string): string {
  return email
    .split("@")[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(" ");
}

const ROLE_INBOX = /^(info|business|hello|support|admin|team|sales|contact)@/;

/** What to call someone in a greeting. Shared inboxes get no name. */
export function greetingName(user: DocUser): string {
  if (ROLE_INBOX.test(user.email) && user.name === nameFromEmail(user.email)) return "";
  return user.name.split(" ")[0];
}

const SAFE_URL = /^(https?:|mailto:|tel:|\/(?!\/)|#)/i;

/** Drops link and media URLs with schemes a browser could execute. */
export function cleanContent<T>(value: T): T {
  if (Array.isArray(value)) return value.map(cleanContent) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] =
        (k === "href" || k === "url") && typeof v === "string" && v !== "" && !SAFE_URL.test(v.trim())
          ? ""
          : cleanContent(v);
    }
    return out as T;
  }
  return value;
}

/** Plain text of a document, for search. */
export function contentText(value: unknown): string {
  const parts: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") return void parts.push(v); // templates use plain strings
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== "object") return;
    const node = v as Record<string, unknown>;
    if (typeof node.text === "string") parts.push(node.text);
    const props = node.props as Record<string, unknown> | undefined;
    if (typeof props?.name === "string") parts.push(props.name);
    if (typeof props?.caption === "string") parts.push(props.caption);
    walk(node.content);
    walk(node.rows);
    walk(node.cells);
    walk(node.children);
    if (node.props || node.id) parts.push("\n");
  };
  walk(value);
  return parts.join(" ").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim().slice(0, 200_000);
}

/** Swaps file ids inside a document body (used when duplicating). */
export function remapFiles(content: unknown[], ids: Map<string, string>): unknown[] {
  let json = JSON.stringify(content);
  for (const [from, to] of ids) json = json.replaceAll(`/api/docs/files/${from}`, `/api/docs/files/${to}`);
  return JSON.parse(json);
}

/** Lets a public page load its own files by carrying the share token. */
export function withShareToken(content: unknown[], token: string): unknown[] {
  return JSON.parse(
    JSON.stringify(content).replace(/\/api\/docs\/files\/([0-9a-f-]{36})/g, `/api/docs/files/$1?s=${token}`)
  );
}
