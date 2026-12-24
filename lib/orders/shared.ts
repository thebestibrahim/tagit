// Client-safe facts about a tag/card order. Both the brand and admin screens,
// and the emails, read from here so an order is described the same way everywhere.

// How long a brand has to pay once we approve. After this the order is cancelled.
export const PAYMENT_WINDOW_DAYS = 14;
// Days before the pay-by date that we send one reminder.
export const PAYMENT_REMINDER_DAYS_BEFORE = 3;

export const DELIVERY_NOTE =
  "Usually 5 to 10 working days after payment. It can take longer if there are any issues, and we will let you know.";

export type OrderStatus =
  | "pending"
  | "awaiting_payment"
  | "processing"
  | "generated"
  | "written"
  | "shipped"
  | "declined"
  | "cancelled";

export const CANCELLABLE: OrderStatus[] = ["pending", "awaiting_payment"];

export type OrderStep = {
  title: string;
  detail: string;
  date: string | null;
  state: "done" | "current" | "upcoming" | "stopped";
};

export function orderSteps(order: {
  status: string;
  created_at: string;
  reviewed_at?: string | null;
  paid_at?: string | null;
  shipped_at?: string | null;
  closed_at?: string | null;
  close_reason?: string | null;
}): OrderStep[] {
  const placed: OrderStep = { title: "Order placed", detail: "Request received.", date: order.created_at, state: "done" };

  if (order.status === "declined" || order.status === "cancelled") {
    const approved: OrderStep[] = order.reviewed_at && order.status === "cancelled"
      ? [{ title: "Approved", detail: "Tagit confirmed the order.", date: order.reviewed_at, state: "done" }]
      : [];
    return [
      placed,
      ...approved,
      {
        title: order.status === "declined" ? "Declined" : "Cancelled",
        detail: order.close_reason || "This order will not be made. Nothing is owed.",
        date: order.closed_at ?? null,
        state: "stopped",
      },
    ];
  }

  const at: Record<string, number> = { pending: 1, awaiting_payment: 2, processing: 3, generated: 3, written: 3, shipped: 5 };
  const current = at[order.status] ?? 1;
  const state = (i: number): OrderStep["state"] => (i < current ? "done" : i === current ? "current" : "upcoming");

  const steps: OrderStep[] = [
    placed,
    {
      title: current > 1 ? "Approved" : "Review",
      detail: current > 1 ? "Tagit confirmed the order." : "Tagit is checking the order. Payment comes after approval.",
      date: order.reviewed_at ?? null,
      state: state(1),
    },
    {
      title: current > 2 ? "Paid" : "Payment",
      detail: current > 2 ? "Payment received." : current === 2 ? "Waiting for payment." : "After approval.",
      date: order.paid_at ?? null,
      state: state(2),
    },
    {
      title: "In production",
      detail: current > 3 ? "The tags and cards were made." : current === 3 ? DELIVERY_NOTE : "Starts once the order is paid.",
      date: null,
      state: state(3),
    },
    {
      title: "Shipped",
      detail: current > 3 ? "Shipped by Tagit." : "An email goes out when it leaves Tagit.",
      date: order.shipped_at ?? null,
      state: state(4),
    },
  ];
  // Orders we made without charging (or from before payments) show no "Paid" step.
  return current > 2 && !order.paid_at ? steps.filter((s) => s.title !== "Paid") : steps;
}
