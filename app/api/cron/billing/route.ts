import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/logger";
import { closeOrder } from "@/lib/orders/actions";
import { PAYMENT_REMINDER_DAYS_BEFORE } from "@/lib/orders/shared";
import { sendOrderEmail } from "@/lib/email";
import { formatNaira } from "@/lib/billing/pricing";
import { NextResponse } from "next/server";
import {
  createSubscriptionInvoice,
  sendInvoiceEmail,
  sendTrialEndedInvoice,
  invoiceNumber,
  invoicePayUrl,
} from "@/lib/billing/invoices";
import { getEffectivePrice } from "@/lib/billing/pricing";
import { OVERDUE_REMINDER_DAYS, FINAL_WARNING_DAY, SUSPENSION_DAY } from "@/lib/billing/lifecycle";
import {
  sendTrialEnding7Email,
  sendTrialEndingTomorrowEmail,
  sendInvoiceReminderEmail,
  sendAccountSuspendedEmail,
} from "@/lib/email";

// Daily billing cron (08:00). Guarded by CRON_SECRET.
// Four tasks: trial endings, due invoices, overdue escalation, suspensions.
// It NEVER touches scanning — /v/[token] always works.
export async function GET(request: Request) {
  const auth = request.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const today = startOfDay(new Date());
  const todayStr = today.toISOString().slice(0, 10);
  const result = { trials: 0, invoices: 0, reminders: 0, suspensions: 0 };

  // ── Task 1 — trial endings ──────────────────────────────────────────────
  try {
    const { data: trials } = await admin
      .from("subscriptions")
      .select("*, plans(name, monthly_price), companies(name, email)")
      .eq("status", "trialing");

    for (const sub of trials ?? []) {
      const s = sub as typeof sub & {
        plans: { name: string; monthly_price: number } | null;
        companies: { name: string; email: string } | null;
      };
      if (!s.trial_ends_at || !s.companies?.email) continue;
      const endsAt = startOfDay(new Date(s.trial_ends_at));
      const days = daysBetween(today, endsAt);
      const firstAmount = getEffectivePrice(
        s.plans?.monthly_price ?? 0,
        s.custom_monthly_price,
        s.billing_interval
      );

      if (days === 7) {
        await sendTrialEnding7Email(s.companies.email, {
          companyName: s.companies.name,
          trialEndsAt: s.trial_ends_at,
          firstInvoiceAmount: firstAmount,
        }).catch((e) => log.error("cron/billing", "7-day trial email", e));
      } else if (days === 1) {
        await sendTrialEndingTomorrowEmail(s.companies.email, {
          companyName: s.companies.name,
          trialEndsAt: s.trial_ends_at,
          firstInvoiceAmount: firstAmount,
        }).catch((e) => log.error("cron/billing", "1-day trial email", e));
      } else if (endsAt <= today) {
        // Trial over: issue the first invoice (with PDF) and hold the brand in
        // `past_due` — "awaiting first payment". The dashboard stays usable but
        // limited (no new batch orders) until they pay; settleInvoice promotes
        // them to `active`. If they never pay, the normal overdue escalation
        // below suspends them at day 21.
        const invoice = await createSubscriptionInvoice(admin, s.id);
        await sendTrialEndedInvoice(admin, invoice.id);
        await admin.from("subscriptions").update({ status: "past_due" }).eq("id", s.id);
        result.trials += 1;
        result.invoices += 1;
      }
    }
  } catch (err) {
    log.error("cron/billing", "Task 1 (trials) failed", err);
  }

  // ── Task 2 — subscription invoices due today ────────────────────────────
  try {
    const { data: due } = await admin
      .from("subscriptions")
      .select("id, current_period_end")
      .eq("status", "active");

    for (const sub of due ?? []) {
      if (!sub.current_period_end) continue;
      if (sub.current_period_end.slice(0, 10) !== todayStr) continue;

      // Guard against double-generation: skip if an invoice already exists for
      // this subscription created today.
      const { data: existing } = await admin
        .from("invoices")
        .select("id")
        .eq("subscription_id", sub.id)
        .gte("created_at", `${todayStr}T00:00:00Z`)
        .maybeSingle();
      if (existing) continue;

      // createSubscriptionInvoice applies + consumes the subscription discount
      // and advances the billing period.
      const invoice = await createSubscriptionInvoice(admin, sub.id);
      await sendInvoiceEmail(admin, invoice.id, "subscription");
      result.invoices += 1;
    }
  } catch (err) {
    log.error("cron/billing", "Task 2 (invoices) failed", err);
  }

  // ── Task 3 + 4 — overdue escalation + suspension ────────────────────────
  try {
    const { data: overdue } = await admin
      .from("invoices")
      .select("*, companies(name, email)")
      .eq("status", "sent")
      .lt("due_date", todayStr);

    for (const inv of overdue ?? []) {
      const i = inv as typeof inv & { companies: { name: string; email: string } | null };
      const email = i.companies?.email;
      const dueDate = startOfDay(new Date(i.due_date));
      const daysOverdue = daysBetween(dueDate, today);
      const now = new Date().toISOString();

      // A tag order that was not paid in time is cancelled. It is not a debt.
      if (i.type === "batch") {
        if (i.batch_id) {
          await closeOrder(admin, i.batch_id, { as: "cancelled", from: ["awaiting_payment"], reason: "Not paid in time.", event: "expired" });
        }
        continue;
      }

      if (daysOverdue >= SUSPENSION_DAY && !i.suspended_at) {
        await admin.from("invoices").update({ status: "overdue", suspended_at: now }).eq("id", i.id);
        await admin
          .from("subscriptions")
          .update({ status: "suspended", updated_at: now })
          .eq("company_id", i.company_id);
        if (email) {
          await sendAccountSuspendedEmail(email, {
            companyName: i.companies!.name,
            invoiceNumber: invoiceNumber(i),
            amount: i.amount,
            payUrl: invoicePayUrl(i.id),
          }).catch((e) => log.error("cron/billing", "Suspension email", e));
        }
        result.suspensions += 1;
        continue;
      }

      if (daysOverdue >= FINAL_WARNING_DAY && !i.reminder_14_sent_at) {
        if (email) {
          await sendInvoiceReminderEmail(email, {
            companyName: i.companies!.name,
            invoiceNumber: invoiceNumber(i),
            amount: i.amount,
            daysOverdue,
            payUrl: invoicePayUrl(i.id),
            finalWarning: true,
          }).catch((e) => log.error("cron/billing", "Day 14 email", e));
        }
        await admin.from("invoices").update({ reminder_14_sent_at: now }).eq("id", i.id);
        result.reminders += 1;
      } else if (daysOverdue >= OVERDUE_REMINDER_DAYS[1] && !i.reminder_7_sent_at) {
        if (email) {
          await sendInvoiceReminderEmail(email, {
            companyName: i.companies!.name,
            invoiceNumber: invoiceNumber(i),
            amount: i.amount,
            daysOverdue,
            payUrl: invoicePayUrl(i.id),
            finalWarning: false,
          }).catch((e) => log.error("cron/billing", "Day 7 email", e));
        }
        await admin.from("invoices").update({ reminder_7_sent_at: now }).eq("id", i.id);
        result.reminders += 1;
      } else if (daysOverdue >= OVERDUE_REMINDER_DAYS[0] && !i.reminder_3_sent_at) {
        if (email) {
          await sendInvoiceReminderEmail(email, {
            companyName: i.companies!.name,
            invoiceNumber: invoiceNumber(i),
            amount: i.amount,
            daysOverdue,
            payUrl: invoicePayUrl(i.id),
            finalWarning: false,
          }).catch((e) => log.error("cron/billing", "Day 3 email", e));
        }
        await admin.from("invoices").update({ reminder_3_sent_at: now }).eq("id", i.id);
        result.reminders += 1;
      }
    }
  } catch (err) {
    log.error("cron/billing", "Task 3/4 (overdue) failed", err);
  }

  // ── Task 5 — one reminder before an approved order expires ──────────────
  try {
    const remindBy = new Date(today.getTime() + PAYMENT_REMINDER_DAYS_BEFORE * 86400000).toISOString().slice(0, 10);
    const { data: expiring } = await admin
      .from("invoices")
      .select("id, amount, due_date, companies(name, email)")
      .eq("type", "batch")
      .eq("status", "sent")
      .is("reminder_3_sent_at", null)
      .gte("due_date", todayStr)
      .lte("due_date", remindBy);

    for (const inv of expiring ?? []) {
      const company = (inv as unknown as { companies: { name: string; email: string } | null }).companies;
      const payUrl = invoicePayUrl(inv.id);
      if (company?.email && payUrl) {
        await sendOrderEmail(company.email, {
          subject: "Your approved order is waiting for payment",
          heading: "Still want this order?",
          lines: [
            `${company.name}, your order of ${formatNaira(inv.amount)} is approved and waiting for payment.`,
            `Pay by ${new Date(inv.due_date).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}, or it will be cancelled.`,
          ],
          link: { text: "Pay now", url: payUrl },
        }).catch((e) => log.error("cron/billing", "Order reminder email", e));
      }
      await admin.from("invoices").update({ reminder_3_sent_at: new Date().toISOString() }).eq("id", inv.id);
      result.reminders += 1;
    }
  } catch (err) {
    log.error("cron/billing", "Task 5 (order reminders) failed", err);
  }

  return NextResponse.json({ ok: true, ...result });
}

function startOfDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}
