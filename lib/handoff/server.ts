import { createHash, randomBytes } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { AWAY_AFTER_MS, LIFETIME_MS, MAX_ITEMS, type ItemStatus, type LaptopItem, type PhoneState, type Target, type Wanted } from "./shared";

const BUCKET = "photo-handoff";
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const until = () => new Date(Date.now() + LIFETIME_MS).toISOString();

type Admin = ReturnType<typeof createAdminClient>;

/** Delete handoffs and any photos still waiting in them. */
async function discard(admin: Admin, ids: string[]) {
  if (ids.length === 0) return;
  const { data } = await admin.from("photo_handoff_items").select("path").in("handoff_id", ids).eq("status", "sent");
  if (data?.length) {
    const { error } = await admin.storage.from(BUCKET).remove(data.map((i) => i.path));
    // Keep the rows, which are the only record of those files, for the next sweep.
    if (error) return;
  }
  await admin.from("photo_handoffs").delete().in("id", ids);
}

/** Open a handoff for a brand. The token is returned once and never stored. */
export async function openHandoff(companyId: string, wanted: Wanted): Promise<{ id: string; token: string } | null> {
  const admin = createAdminClient();
  // Laptops that were just closed leave handoffs behind. Sweep a few each time.
  const { data: old } = await admin.from("photo_handoffs").select("id").lt("expires_at", new Date().toISOString()).limit(20);
  await discard(admin, (old ?? []).map((h) => h.id));

  const token = randomBytes(24).toString("base64url");
  const { data } = await admin
    .from("photo_handoffs")
    .insert({ company_id: companyId, token_hash: hash(token), wanted, expires_at: until() })
    .select("id")
    .single();
  return data ? { id: data.id, token } : null;
}

export async function closeHandoff(companyId: string, id: string) {
  const admin = createAdminClient();
  const { data } = await admin.from("photo_handoffs").select("id").eq("id", id).eq("company_id", companyId).maybeSingle();
  if (data) await discard(admin, [data.id]);
}

/**
 * The laptop checking in: it says what the form still needs and what became of
 * the photos it collected, and gets the ones waiting. Null when it isn't open.
 */
export async function syncLaptop(
  companyId: string,
  id: string,
  wanted: Wanted,
  done: { id: string; ok: boolean }[]
): Promise<{ connected: boolean; items: LaptopItem[] } | null> {
  const admin = createAdminClient();
  const now = new Date().toISOString();
  const { data: handoff } = await admin
    .from("photo_handoffs")
    .update({ wanted, laptop_seen_at: now, expires_at: until() })
    .eq("id", id)
    .eq("company_id", companyId)
    .gt("expires_at", now)
    .select("id, phone_seen_at")
    .maybeSingle();
  if (!handoff) return null;

  for (const ok of [true, false]) {
    const ids = done.filter((d) => d.ok === ok).map((d) => d.id);
    if (ids.length === 0) continue;
    const { data: settled } = await admin
      .from("photo_handoff_items")
      .update({ status: ok ? "placed" : "failed" })
      .eq("handoff_id", id)
      .eq("status", "sent")
      .in("id", ids)
      .select("path");
    if (settled?.length) await admin.storage.from(BUCKET).remove(settled.map((i) => i.path));
  }

  const { data: waiting } = await admin
    .from("photo_handoff_items")
    .select("id, target, path")
    .eq("handoff_id", id)
    .eq("status", "sent")
    .order("created_at");
  if (!waiting?.length) return { connected: !!handoff.phone_seen_at, items: [] };
  const { data: links } = await admin.storage.from(BUCKET).createSignedUrls(waiting.map((i) => i.path), 600);
  const items = waiting.flatMap((item) => {
    const url = links?.find((l) => l.path === item.path)?.signedUrl;
    return url ? [{ id: item.id, target: item.target as Target, url }] : [];
  });
  return { connected: true, items };
}

/** Find the open handoff a phone's link belongs to. */
async function byToken(admin: Admin, token: string) {
  if (!/^[\w-]{32}$/.test(token)) return null;
  const { data } = await admin
    .from("photo_handoffs")
    .select("id, company_id, wanted, laptop_seen_at")
    .eq("token_hash", hash(token))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return data;
}

/** What the phone should show, or null when the code is no longer good. */
export async function phoneState(token: string): Promise<PhoneState | null> {
  const admin = createAdminClient();
  const handoff = await byToken(admin, token);
  if (!handoff) return null;
  const [{ data: company }, { data: items }] = await Promise.all([
    admin.from("companies").select("name").eq("id", handoff.company_id).maybeSingle(),
    admin.from("photo_handoff_items").select("id, target, status").eq("handoff_id", handoff.id).order("created_at"),
    admin.from("photo_handoffs").update({ phone_seen_at: new Date().toISOString() }).eq("id", handoff.id),
  ]);
  return {
    brand: company?.name ?? "",
    wanted: handoff.wanted as Wanted,
    items: (items ?? []).map((i) => ({ id: i.id, target: i.target as Target, status: i.status as ItemStatus })),
    laptopAway: Date.now() - Date.parse(handoff.laptop_seen_at) > AWAY_AFTER_MS,
  };
}

/** Keep a photo from the phone until the laptop collects it. */
export async function receivePhoto(
  token: string,
  target: Target,
  bytes: Uint8Array,
  image: { mime: string; ext: string }
): Promise<{ ok: true; id: string } | { ok: false; error: string; status: number }> {
  const admin = createAdminClient();
  const handoff = await byToken(admin, token);
  if (!handoff) return { ok: false, error: "This code has expired. Make a new one on your laptop.", status: 410 };
  const { count } = await admin.from("photo_handoff_items").select("id", { count: "exact", head: true }).eq("handoff_id", handoff.id);
  if ((count ?? 0) >= MAX_ITEMS) return { ok: false, error: "That's the most photos one code can take. Make a new one on your laptop.", status: 429 };

  const path = `${handoff.id}/${crypto.randomUUID()}.${image.ext}`;
  const failed = { ok: false, error: "The photo didn't go through. Try again.", status: 500 } as const;
  const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: image.mime });
  if (error) return failed;
  const { data } = await admin.from("photo_handoff_items").insert({ handoff_id: handoff.id, target, path }).select("id").single();
  if (data) return { ok: true, id: data.id };
  await admin.storage.from(BUCKET).remove([path]);
  return failed;
}
