import { describe, it, expect, vi, beforeEach } from "vitest";

const mail = vi.hoisted(() => ({
  sendOrderEmail: vi.fn(async (..._a: unknown[]) => {}),
  sendBatchInvoiceEmail: vi.fn(async (..._a: unknown[]) => {}),
  sendPaymentConfirmedEmail: vi.fn(async (..._a: unknown[]) => {}),
}));
vi.mock("@/lib/email", () => mail);
vi.mock("@/lib/paystack", () => ({
  initializeTransaction: vi.fn(async () => ({ authorization_url: "https://paystack.test/x" })),
  buildReference: vi.fn(() => "ref"),
}));
vi.mock("@/lib/billing/invoice-pdf", () => ({ generateInvoicePdf: vi.fn(async () => Buffer.from("")) }));

import { approveOrder, closeOrder } from "@/lib/orders/actions";
import { settleInvoice } from "@/lib/billing/settle";

type Row = Record<string, unknown>;

// A small in-memory stand-in for the parts of Supabase the order flow uses.
function memoryDb(tables: Record<string, Row[]>) {
  let seq = 0;
  const from = (name: string) => {
    const rows = (tables[name] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    let inserted: Row[] | null = null;
    const run = () => {
      if (inserted) return inserted;
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (patch) hit.forEach((r) => Object.assign(r, patch));
      return hit.map((r) => ({ ...r }));
    };
    const q: Record<string, unknown> = {
      select: () => q,
      order: () => q,
      limit: () => q,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), q),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      update: (p: Row) => ((patch = p), q),
      insert: (d: Row | Row[]) => {
        inserted = (Array.isArray(d) ? d : [d]).map((r) => ({ id: `${name}-${++seq}`, created_at: new Date().toISOString(), ...r }));
        rows.push(...inserted);
        return q;
      },
      single: async () => ({ data: run()[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (res: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(res),
    };
    return q;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { db: { from } as any, tables };
}

function seed(extra: Record<string, Row[]> = {}) {
  return memoryDb({
    companies: [{ id: "c1", name: "Maison", email: "brand@test.co" }],
    tag_batches: [{ id: "b1", company_id: "c1", status: "pending", batch_size: 100, cards_quantity: 0, batch_type: "tags" }],
    subscriptions: [{ company_id: "c1", tags_ordered_total: 100, cards_ordered_total: 0 }],
    invoices: [],
    ...extra,
  });
}

const subjects = () => mail.sendOrderEmail.mock.calls.map((c) => (c[1] as { subject: string }).subject);

describe("order flow", () => {
  beforeEach(() => vi.clearAllMocks());

  it("invoices only on approval, and moves to production only on payment", async () => {
    const { db, tables } = seed();
    expect(await approveOrder(db, "b1")).toEqual({ ok: true });
    expect(tables.tag_batches[0].status).toBe("awaiting_payment");
    expect(tables.invoices).toHaveLength(1);
    expect(mail.sendBatchInvoiceEmail).toHaveBeenCalledTimes(1);

    const invoice = tables.invoices[0] as never as Parameters<typeof settleInvoice>[1];
    await settleInvoice(db, { ...invoice }, { reference: "r", amount: invoice.amount });
    expect(tables.tag_batches[0].status).toBe("processing");
    expect(subjects()).toEqual(["Paid, ready to make: Maison"]);
  });

  it("does not invoice twice when approve is clicked twice", async () => {
    const { db, tables } = seed();
    await approveOrder(db, "b1");
    expect(await approveOrder(db, "b1")).toMatchObject({ ok: false, status: 409 });
    expect(tables.invoices).toHaveLength(1);
  });

  it("declines with a reason, owes nothing and returns the allowance", async () => {
    const { db, tables } = seed();
    await closeOrder(db, "b1", { as: "declined", from: ["pending"], reason: "Out of stock", event: "declined" });
    expect(tables.tag_batches[0]).toMatchObject({ status: "declined", close_reason: "Out of stock" });
    expect(tables.subscriptions[0].tags_ordered_total).toBe(0);
    expect(tables.invoices).toHaveLength(0);
  });

  it("cancelling an approved order voids the invoice and restores its discount", async () => {
    const { db, tables } = seed({
      discounts: [{ id: "d1", company_id: "c1", type: "batch", is_active: true, percentage: 10, used: 0, duration: 1 }],
    });
    await approveOrder(db, "b1");
    expect(tables.discounts[0]).toMatchObject({ used: 1, is_active: false });
    await closeOrder(db, "b1", { as: "cancelled", from: ["awaiting_payment"], event: "expired" });
    expect(tables.invoices[0].status).toBe("cancelled");
    expect(tables.discounts[0]).toMatchObject({ used: 0, is_active: true });
  });

  it("a fully discounted order goes straight to production", async () => {
    const { db, tables } = seed({
      discounts: [{ id: "d1", company_id: "c1", type: "batch", is_active: true, percentage: 100, used: 0, duration: 1 }],
    });
    await approveOrder(db, "b1");
    expect(tables.tag_batches[0].status).toBe("processing");
    expect(tables.invoices[0].status).toBe("paid");
  });

  it("never pulls a shipped order back when its old invoice is paid", async () => {
    const invoice = { id: "i1", company_id: "c1", batch_id: "b1", type: "batch", status: "overdue", amount: 500, subtotal: 500, discount_amount: 0, created_at: "2026-06-14T00:00:00Z" };
    const { db, tables } = seed({ invoices: [{ ...invoice }] });
    tables.tag_batches[0].status = "shipped";
    await settleInvoice(db, invoice as never, { reference: "r", amount: 500 });
    expect(tables.tag_batches[0].status).toBe("shipped");
  });

  it("reopens a cancelled order that is then paid from an old checkout tab", async () => {
    const { db, tables } = seed();
    await approveOrder(db, "b1");
    const stale = { ...tables.invoices[0] };
    await closeOrder(db, "b1", { as: "cancelled", from: ["awaiting_payment"], event: "cancelled" });
    await settleInvoice(db, stale as never, { reference: "r", amount: stale.amount as number });
    expect(tables.tag_batches[0].status).toBe("processing");
    expect(tables.subscriptions[0].tags_ordered_total).toBe(100);
  });

  it("refuses to close an order that has been paid for", async () => {
    const { db, tables } = seed({ invoices: [{ id: "i1", batch_id: "b1", status: "paid" }] });
    expect(await closeOrder(db, "b1", { as: "declined", from: ["pending"], event: "declined" })).toMatchObject({ ok: false, status: 409 });
    expect(tables.tag_batches[0].status).toBe("pending");
  });
});
