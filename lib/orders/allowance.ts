import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { log } from "@/lib/logger";

// Moves a brand's lifetime tag/card totals. Negative numbers give allowance
// back (an order that was never made); totals never drop below zero.
export async function releaseAllowance(
  db: SupabaseClient<Database>,
  companyId: string,
  tags: number,
  cards: number
): Promise<void> {
  const { data: sub } = await db
    .from("subscriptions")
    .select("tags_ordered_total, cards_ordered_total")
    .eq("company_id", companyId)
    .maybeSingle();
  if (!sub) return;
  const { error } = await db
    .from("subscriptions")
    .update({
      tags_ordered_total: Math.max(0, sub.tags_ordered_total + tags),
      cards_ordered_total: Math.max(0, sub.cards_ordered_total + cards),
    })
    .eq("company_id", companyId);
  if (error) log.error("orders/allowance", "Could not adjust order totals", error);
}
