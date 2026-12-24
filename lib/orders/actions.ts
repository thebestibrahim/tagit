// The only places an order changes hands: approve, and close (decline, cancel,
// expire). Payment lives in lib/billing/settle.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { createBatchInvoice, sendInvoiceEmail } from "@/lib/billing/invoices";
import { settleInvoice } from "@/lib/billing/settle";
import { restoreDiscount } from "@/lib/billing/discounts";
import { releaseAllowance } from "@/lib/orders/allowance";
import { notifyOrder } from "@/lib/orders/notify";
import { PAYMENT_WINDOW_DAYS, type OrderStatus } from "@/lib/orders/shared";
import { log } from "@/lib/logger";

type DB = SupabaseClient<Database>;
export type ActionResult = { ok: true } | { ok: false; status: number; error: string };

export async function approveOrder(db: DB, batchId: string): Promise<ActionResult> {
  // Claim the order first so two clicks cannot raise two invoices.
  const { data: claimed, error: claimError } = await db
    .from("tag_batches")
    .update({ status: "awaiting_payment", reviewed_at: new Date().toISOString() })
    .eq("id", batchId)
    .eq("status", "pending")
    .select("id, company_id");
  if (claimError) {
    log.error("orders/approve", "Status update failed", claimError);
    return { ok: false, status: 500, error: "Could not update the order." };
  }
  if (!claimed?.length) return { ok: false, status: 409, error: "This order has already been reviewed." };

  try {
    // Orders placed before this flow may already carry an invoice. Reuse it.
    const { data: existing } = await db
      .from("invoices")
      .select("*")
      .eq("batch_id", batchId)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(1);
    let invoice = existing?.[0] ?? null;

    if (invoice?.status === "paid") {
      await db.from("tag_batches").update({ status: "processing" }).eq("id", batchId);
      return { ok: true };
    }

    if (invoice) {
      const due = new Date(Date.now() + PAYMENT_WINDOW_DAYS * 86400000).toISOString().slice(0, 10);
      await db
        .from("invoices")
        .update({ status: "sent", due_date: due, suspended_at: null, reminder_3_sent_at: null })
        .eq("id", invoice.id);
    } else {
      invoice = await createBatchInvoice(db, batchId, claimed[0].company_id);
    }

    if (invoice.amount <= 0) {
      // Nothing to pay (full discount): settle now so it does not wait forever.
      await settleInvoice(db, invoice, { reference: `free_${invoice.id}`, amount: 0, payload: { source: "free" } });
    } else {
      await sendInvoiceEmail(db, invoice.id, "batch");
    }
    return { ok: true };
  } catch (err) {
    log.error("orders/approve", `Invoicing failed for ${batchId}`, err);
    await db.from("tag_batches").update({ status: "pending", reviewed_at: null }).eq("id", batchId).eq("status", "awaiting_payment");
    return { ok: false, status: 500, error: "Could not create the invoice. The order is still waiting for review." };
  }
}

export async function closeOrder(
  db: DB,
  batchId: string,
  opts: { as: "declined" | "cancelled"; from: OrderStatus[]; reason?: string | null; event: "declined" | "cancelled" | "expired" }
): Promise<ActionResult> {
  // Money already received: this needs a refund decision, not a quiet close.
  const { data: paid, error: paidError } = await db.from("invoices").select("id").eq("batch_id", batchId).eq("status", "paid").limit(1);
  if (paidError) return { ok: false, status: 500, error: "Could not check the payment. Please try again." };
  if (paid?.length) return { ok: false, status: 409, error: "This order has been paid for, so it cannot be cancelled here. Please contact Tagit." };

  const { data: closed, error } = await db
    .from("tag_batches")
    .update({ status: opts.as, closed_at: new Date().toISOString(), close_reason: opts.reason?.trim().slice(0, 500) || null })
    .eq("id", batchId)
    .in("status", opts.from)
    .select("id, company_id, batch_size, cards_quantity");
  if (error) {
    log.error("orders/close", "Status update failed", error);
    return { ok: false, status: 500, error: "Could not update the order." };
  }
  if (!closed?.length) return { ok: false, status: 409, error: "This order can no longer be changed." };
  const batch = closed[0];

  const { data: voided, error: voidError } = await db
    .from("invoices")
    .update({ status: "cancelled" })
    .eq("batch_id", batchId)
    .in("status", ["sent", "overdue", "draft"])
    .select("discount_id");
  if (voidError) log.error("orders/close", `Invoice for ${batchId} was not voided`, voidError);
  for (const inv of voided ?? []) {
    if (inv.discount_id) await restoreDiscount(db, inv.discount_id);
  }

  await releaseAllowance(db, batch.company_id, -(batch.batch_size ?? 0), -(batch.cards_quantity ?? 0));
  await notifyOrder(db, batchId, opts.event);
  return { ok: true };
}
