import { Check, X } from "lucide-react";
import LocalTime from "@/components/ui/LocalTime";
import { orderSteps } from "@/lib/orders/shared";

export default function OrderTimeline({ order }: { order: Parameters<typeof orderSteps>[0] }) {
  const steps = orderSteps(order);
  return (
    <ol className="card-raised rounded-2xl p-6 mb-8" aria-label="Order progress">
      {steps.map((step, i) => {
        const done = step.state === "done";
        const current = step.state === "current";
        const stopped = step.state === "stopped";
        return (
          <li key={step.title} className="flex gap-4" aria-current={current ? "step" : undefined}>
            <div className="flex flex-col items-center">
              <span
                aria-hidden
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: done ? "var(--color-onyx)" : stopped ? "#991B1B" : "transparent",
                  border: `2px solid ${done ? "var(--color-onyx)" : stopped ? "#991B1B" : current ? "var(--color-gold)" : "var(--color-cream)"}`,
                  color: "var(--color-pearl)",
                }}
              >
                {done && <Check size={12} />}
                {stopped && <X size={12} />}
                {current && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "var(--color-gold)" }} />}
              </span>
              {i < steps.length - 1 && <span aria-hidden className="w-px flex-1" style={{ backgroundColor: "var(--color-cream)" }} />}
            </div>
            <div className="flex-1 pb-5">
              <div className="flex justify-between gap-3">
                <p className="text-body-sm font-semibold" style={{ color: step.state === "upcoming" ? "var(--color-mist)" : "var(--color-charcoal)" }}>
                  {step.title}
                </p>
                {step.date && (
                  <span className="text-caption shrink-0" style={{ color: "var(--color-mist)" }}>
                    <LocalTime iso={step.date} pattern="d MMM" />
                  </span>
                )}
              </div>
              <p className="text-caption mt-0.5" style={{ color: "var(--color-slate)" }}>{step.detail}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
