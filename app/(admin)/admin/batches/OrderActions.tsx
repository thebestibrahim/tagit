"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

type Action = "approve" | "decline" | "generate" | "paid";

/**
 * The team's next step on an order: review it, record an offline payment, or
 * generate the tags once paid. Programming and shipping live in
 * BatchFulfilActions.
 */
export default function OrderActions({ batchId, status, invoiceId }: { batchId: string; status: string; invoiceId?: string | null }) {
  const router = useRouter();
  const [loading, setLoading] = useState<Action | null>(null);
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState("");

  async function run(action: Action, url: string, done: string, body?: unknown) {
    setLoading(action);
    const res = await fetch(url, { method: "POST", body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    setLoading(null);
    if (!res.ok) { toast.error(json.error ?? "That did not work."); return; }
    toast.success(done);
    setClosing(false);
    router.refresh();
  }

  const base = `/api/admin/batches/${batchId}`;
  const spinner = (a: Action) => loading === a && <Loader2 size={14} className="animate-spin" aria-hidden />;
  const reviewing = status === "pending";

  if (closing) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <input
          autoFocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          aria-label="Reason, shown to the brand"
          placeholder="Reason, the brand will see this"
          className="app-input"
          style={{ width: 280 }}
        />
        <button type="button" className="ov-btn ov-btn-quiet" onClick={() => setClosing(false)}>Back</button>
        <button
          type="button"
          className="ov-btn"
          style={{ backgroundColor: "#9b2c2c" }}
          disabled={loading !== null || !reason.trim()}
          onClick={() => run("decline", `${base}/decline`, reviewing ? "Order declined" : "Order cancelled", { reason })}
        >
          {spinner("decline")}
          {reviewing ? "Decline order" : "Cancel order"}
        </button>
      </div>
    );
  }

  if (reviewing) {
    return (
      <div className="flex items-center gap-2">
        <button type="button" className="ov-btn" disabled={loading !== null} onClick={() => run("approve", `${base}/approve`, "Approved. The brand has been asked to pay.")}>
          {spinner("approve")}
          Approve order
        </button>
        <button type="button" className="ov-btn ov-btn-quiet" onClick={() => setClosing(true)}>Decline</button>
      </div>
    );
  }

  if (status === "awaiting_payment") {
    return (
      <div className="flex items-center gap-2">
        {invoiceId && (
          <button type="button" className="ov-btn" disabled={loading !== null} onClick={() => run("paid", `/api/admin/billing/invoices/${invoiceId}/mark-paid`, "Marked as paid")}>
            {spinner("paid")}
            Mark paid (offline)
          </button>
        )}
        <button type="button" className="ov-btn ov-btn-quiet" onClick={() => setClosing(true)}>Cancel order</button>
      </div>
    );
  }

  if (status === "processing") {
    return (
      <button type="button" className="ov-btn" disabled={loading !== null} onClick={() => run("generate", `${base}/generate`, "Tags generated")}>
        {spinner("generate")}
        Generate tags
      </button>
    );
  }

  return null;
}
