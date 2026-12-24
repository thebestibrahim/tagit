// Order emails. All are best effort: a mail failure never blocks an order.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { sendOrderEmail } from "@/lib/email";
import { log } from "@/lib/logger";
import { DELIVERY_NOTE } from "@/lib/orders/shared";

type DB = SupabaseClient<Database>;

export type OrderEvent =
  | "received"
  | "paid"
  | "paid_after_close"
  | "shipped"
  | "declined"
  | "cancelled"
  | "expired";

const TEAM_EMAIL = () => (process.env.TEAM_NOTIFY_EMAIL || "info@tagitlux.com").trim();
const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").trim();

function quantity(b: { batch_size: number | null; cards_quantity: number | null }): string {
  return [b.batch_size ? `${b.batch_size} tags` : "", b.cards_quantity ? `${b.cards_quantity} cards` : ""]
    .filter(Boolean)
    .join(" and ");
}

export async function notifyOrder(db: DB, batchId: string, event: OrderEvent): Promise<void> {
  try {
    const { data: batch } = await db
      .from("tag_batches")
      .select("id, company_id, batch_name, batch_size, cards_quantity, close_reason")
      .eq("id", batchId)
      .single();
    if (!batch) return;
    const { data: company } = await db.from("companies").select("name, email").eq("id", batch.company_id).single();
    if (!company) return;

    const what = `${quantity(batch)}${batch.batch_name ? ` (${batch.batch_name})` : ""}`;
    const brandLink = { text: "View your order", url: `${appUrl()}/dashboard/id-keys/batches/${batch.id}` };
    const teamLink = { text: "Open the order", url: `${appUrl()}/admin/batches/${batch.id}` };
    const reason = batch.close_reason ? `Reason: ${batch.close_reason}` : null;

    const brand: Record<OrderEvent, { subject: string; heading: string; lines: (string | null)[] } | null> = {
      received: {
        subject: "We have your order",
        heading: "Order received",
        lines: [`We have your order for ${what}.`, "We will check it and email you once it is approved. You pay only after that."],
      },
      paid: null, // the payment receipt covers this
      paid_after_close: null,
      shipped: {
        subject: "Your order has shipped",
        heading: "On its way",
        lines: [`Your order for ${what} has left us.`],
      },
      declined: {
        subject: "About your order",
        heading: "We could not approve this order",
        lines: [`Your order for ${what} was not approved. Nothing is owed.`, reason, "You are welcome to place a new order, or reply to this email."],
      },
      cancelled: {
        subject: "Your order was cancelled",
        heading: "Order cancelled",
        lines: [`Your order for ${what} is cancelled. Nothing is owed.`, reason],
      },
      expired: {
        subject: "Your order has expired",
        heading: "Order expired",
        lines: [`Your order for ${what} was not paid in time, so we cancelled it. Nothing is owed.`, "You can place it again whenever you are ready."],
      },
    };

    const team: Partial<Record<OrderEvent, { subject: string; heading: string; lines: string[] }>> = {
      received: {
        subject: `New order to review: ${company.name}`,
        heading: "New order to review",
        lines: [`${company.name} ordered ${what}. Approve or decline it so they know where they stand.`],
      },
      paid: {
        subject: `Paid, ready to make: ${company.name}`,
        heading: "Payment received",
        lines: [`${company.name} paid for ${what}. It is ready for production. ${DELIVERY_NOTE}`],
      },
      paid_after_close: {
        subject: `Paid after being closed: ${company.name}`,
        heading: "Please check this order",
        lines: [`${company.name} paid for ${what} after it had been closed. It has been reopened for production.`],
      },
    };

    const toBrand = brand[event];
    if (toBrand && company.email) {
      await sendOrderEmail(company.email, {
        subject: toBrand.subject,
        heading: toBrand.heading,
        lines: toBrand.lines.filter((l): l is string => !!l),
        link: brandLink,
      }).catch((err) => log.error("orders/notify", `Brand email "${event}" failed for ${batchId}`, err));
    }
    const toTeam = team[event];
    if (toTeam) await sendOrderEmail(TEAM_EMAIL(), { ...toTeam, link: teamLink });
  } catch (err) {
    log.error("orders/notify", `Order email "${event}" failed for ${batchId}`, err);
  }
}
