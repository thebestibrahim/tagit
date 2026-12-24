"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, Loader2 } from "lucide-react";
import { formatNaira } from "@/lib/billing/pricing";
import { CANCELLABLE, type OrderStatus } from "@/lib/orders/shared";

type Invoice = { id: string; amount: number; status: string; due_date: string };

/** The one action an order can need from a brand: pay it, or walk away. */
export default function OrderPayment({ orderId, status, invoice }: { orderId: string; status: string; invoice: Invoice | null }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const canCancel = CANCELLABLE.includes(status as OrderStatus);
  const toPay = status === "awaiting_payment" && invoice && invoice.status !== "paid";

  async function cancel() {
    setLoading(true);
    const res = await fetch(`/api/company/batches/${orderId}/cancel`, { method: "POST" });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) { toast.error(json.error ?? "Could not cancel the order."); return; }
    toast.success("Order cancelled");
    router.refresh();
  }

  if (!canCancel && !invoice) return null;

  return (
    <div className="card-raised rounded-2xl p-6 mb-8 flex flex-wrap items-center gap-4">
      <div className="flex-1 min-w-[14rem]">
        {invoice ? (
          <>
            <p className="font-semibold tabular-nums" style={{ fontSize: "var(--text-body)", color: "var(--color-charcoal)" }}>
              {formatNaira(invoice.amount)}
            </p>
            <p className="text-caption" style={{ color: "var(--color-slate)" }}>
              {toPay
                ? `Approved. Pay by ${new Date(invoice.due_date).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}, or the order is cancelled.`
                : invoice.status === "paid" ? "Paid." : "Unpaid."}{" "}
              <Link href={`/dashboard/features/invoices/${invoice.id}`} style={{ color: "var(--color-charcoal)", textDecoration: "underline" }}>
                {invoice.status === "paid" ? "Receipt" : "Invoice"}
              </Link>
            </p>
          </>
        ) : (
          <p className="text-body-sm" style={{ color: "var(--color-slate)" }}>
            Nothing to pay yet. We will email you once your order is approved.
          </p>
        )}
      </div>

      {canCancel && !confirming && (
        <button type="button" onClick={() => setConfirming(true)} className="ov-btn ov-btn-quiet">Cancel order</button>
      )}
      {canCancel && confirming && (
        <>
          <button type="button" onClick={() => setConfirming(false)} className="ov-btn ov-btn-quiet">Keep order</button>
          <button type="button" onClick={cancel} disabled={loading} className="ov-btn" style={{ backgroundColor: "#9b2c2c" }}>
            {loading && <Loader2 size={14} className="animate-spin" aria-hidden />}
            Yes, cancel it
          </button>
        </>
      )}
      {toPay && !confirming && (
        <a href={`/api/billing/pay/${invoice.id}`} className="ov-btn">
          Pay {formatNaira(invoice.amount)} <ArrowRight size={14} aria-hidden />
        </a>
      )}
    </div>
  );
}
