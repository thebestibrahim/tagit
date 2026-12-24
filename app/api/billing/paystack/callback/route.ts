import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/logger";
import { NextResponse } from "next/server";
import { verifyTransaction } from "@/lib/paystack";
import { settleInvoice } from "@/lib/billing/settle";

// GET /api/billing/paystack/callback?reference=...
// Paystack redirects the payer here after checkout. We verify the transaction
// via the API and settle the invoice synchronously, so the brand gets feedback
// immediately — independent of the async dashboard webhook. Then we redirect to
// the invoice (which now shows Paid). Settlement is idempotent, so if the
// webhook also fires there is no double-processing.
// Paying for an order returns to the order; anything else to its invoice.
function backTo(invoice: { id: string; batch_id: string | null }) {
  return invoice.batch_id
    ? `/dashboard/id-keys/batches/${invoice.batch_id}`
    : `/dashboard/features/invoices/${invoice.id}`;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const reference = url.searchParams.get("reference") ?? url.searchParams.get("trxref");
  const billingHome = new URL("/dashboard/features", url.origin);

  if (!reference) return NextResponse.redirect(billingHome);

  try {
    const admin = createAdminClient();

    // Verify first so we have `metadata.invoice_id` — the stable key. A brand
    // can click "Pay now" more than once (each click mints a fresh Paystack
    // reference via ensurePaystackLink), so `paystack_reference` on the invoice
    // row is whatever was minted LAST, not necessarily the one that just paid.
    // Matching by reference alone would miss the invoice if an earlier, still-
    // valid checkout tab is the one that actually completed.
    const verified = await verifyTransaction(reference);
    const invoiceId = verified?.metadata?.invoice_id as string | undefined;

    const { data: invoice } = invoiceId
      ? await admin.from("invoices").select("*").eq("id", invoiceId).maybeSingle()
      : await admin.from("invoices").select("*").eq("paystack_reference", reference).maybeSingle();

    if (!invoice) {
      log.warn("billing/callback", `No invoice for reference ${reference}`);
      return NextResponse.redirect(billingHome);
    }

    if (verified?.status === "success") {
      await settleInvoice(admin, invoice, {
        reference,
        amount: verified.amount ?? invoice.amount,
        payload: { source: "callback" },
      });
      return NextResponse.redirect(new URL(`${backTo(invoice)}?paid=1`, url.origin));
    }

    // Not successful (abandoned/failed): send them back as they were.
    return NextResponse.redirect(new URL(backTo(invoice), url.origin));
  } catch (err) {
    log.error("billing/callback", "Callback processing failed", err);
    return NextResponse.redirect(billingHome);
  }
}
