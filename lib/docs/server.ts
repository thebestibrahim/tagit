import { cache } from "react";
import { createHash, createHmac, randomBytes } from "crypto";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isDocsHost, type DocFolder, type DocFull, type DocMeta, type DocRole, type DocUser } from "./shared";

export const SESSION_COOKIE = "tagit_docs_session";
const SESSION_DAYS = 30;
export const FILES_BUCKET = "docs-files";

/** Service-role client. The docs tables accept nothing else. */
export const docsDb = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export const hashCode = (email: string, code: string) =>
  createHmac("sha256", process.env.TAGIT_HMAC_SECRET!).update(`docs-login:${email}:${code}`).digest("hex");

export async function startSession(email: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const { error } = await docsDb()
    .from("docs_sessions")
    .insert({ token_hash: sha256(token), email, expires_at: expires.toISOString() });
  if (error) throw error;
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await docsDb().from("docs_sessions").delete().eq("token_hash", sha256(token));
  jar.delete(SESSION_COOKIE);
}

/** The signed-in person, or null. One lookup per request. */
export const getDocsUser = cache(async (): Promise<DocUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const { data } = await docsDb()
    .from("docs_sessions")
    .select("docs_users(email, name)")
    .eq("token_hash", sha256(token))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return (data?.docs_users as unknown as DocUser | null) ?? null;
});

/** URL prefix for docs links: none on docs.tagitlux.com, /docs elsewhere. */
export async function docsBase(): Promise<string> {
  const host = (await headers()).get("host")?.split(":")[0] ?? "";
  return isDocsHost(host) ? "" : "/docs";
}

/** Absolute docs URL for the host this request came in on (emails, links). */
export function docsUrl(request: Request, path: string): string {
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}${isDocsHost(host.split(":")[0]) ? "" : "/docs"}${path}`;
}

export const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Cookie-authenticated writes must come from our own pages. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // non-browser client; browsers always send it on writes
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

type Handler<P> = (ctx: { request: Request; user: DocUser; params: P }) => Promise<Response>;

/** Wraps a route handler with the session and origin checks. */
export function withDocsUser<P = Record<string, never>>(handler: Handler<P>) {
  return async (request: Request, { params }: { params: Promise<P> }) => {
    if (request.method !== "GET" && !sameOrigin(request)) return fail("Request blocked.", 403);
    const user = await getDocsUser();
    if (!user) return fail("Please sign in again.", 401);
    return handler({ request, user, params: await params });
  };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export async function docRole(id: string, email: string): Promise<DocRole | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await docsDb().rpc("docs_role", { p_doc: id, p_email: email });
  if (error) throw error;
  return data as DocRole | null;
}

export async function listDocs(email: string, query?: string | null, trashed = false, folder?: string | null): Promise<DocMeta[]> {
  const { data, error } = await docsDb().rpc("docs_list", {
    p_email: email,
    p_query: query?.trim().slice(0, 100) || null,
    p_trashed: trashed,
    ...(folder && { p_folder: folder }),
  });
  if (error) throw error;
  return data as DocMeta[];
}

export async function listFolders(email: string): Promise<DocFolder[]> {
  const { data, error } = await docsDb()
    .from("docs_folders")
    .select("id, name, scope, owner_email, icon, color")
    .order("name");
  if (error) throw error;
  return (data as DocFolder[]).filter((f) => f.scope === "team" || f.owner_email === email);
}

export async function getDoc(id: string, email: string): Promise<DocFull | null> {
  const role = await docRole(id, email);
  if (!role) return null;
  const db = docsDb();
  const [{ data: doc }, { data: members }] = await Promise.all([
    db
      .from("docs_documents")
      .select("id, title, icon, content, owner_email, team_role, folder_id, share_token, version, trashed_at, updated_at, updated_by")
      .eq("id", id)
      .single(),
    db.from("docs_members").select("email, role").eq("document_id", id).order("created_at"),
  ]);
  if (!doc) return null;
  return {
    ...doc,
    // Only the owner manages the public link, so only they are handed it.
    share_token: role === "owner" ? doc.share_token : null,
    members: members ?? [],
    role,
    snippet: null,
  } as DocFull;
}
