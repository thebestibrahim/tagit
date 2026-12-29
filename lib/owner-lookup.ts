import type { createAdminClient } from "@/lib/supabase/admin";
import { getSiblingTagIds } from "@/lib/tags";
import { recordsForEmail } from "@/lib/owner-visibility";

type AdminClient = ReturnType<typeof createAdminClient>;

/**
 * Every record this email holds on the piece, past or present, newest first.
 * Past owners are included: their name stays on the scan page after a sale, so
 * the choice to show it stays theirs.
 */
export async function findOwnRecords(admin: AdminClient, tagId: string, email: string) {
  const { data: tag } = await admin.from("tags").select("id, product_id").eq("id", tagId).maybeSingle();
  if (!tag) return [];
  const siblingIds = await getSiblingTagIds(admin, tag as { id: string; product_id: string | null });
  const { data } = await admin
    .from("ownership_records")
    .select("id, owner_name, owner_email, acquired_at, name_public, display_name")
    .in("tag_id", siblingIds);
  return recordsForEmail(
    (data ?? []) as {
      id: string;
      owner_name: string;
      owner_email: string;
      acquired_at: string | null;
      name_public: boolean;
      display_name: string | null;
    }[],
    email
  );
}
