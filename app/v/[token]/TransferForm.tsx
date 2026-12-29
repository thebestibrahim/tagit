"use client";

import { useState } from "react";
import { Loader2, CheckCircle2, ArrowRightLeft, MailWarning } from "lucide-react";
import s from "@/components/consumer/consumer.module.css";
import { PRIVATELY_OWNED, type PublicCurrentOwner } from "@/lib/owner-visibility";
import CodeStep from "@/components/consumer/CodeStep";
import { ErrorNote } from "./ClaimForm";

const CURRENCIES = ["NGN", "USD", "EUR", "GBP", "GHS", "KES", "ZAR", "AED", "CHF"];

type Step = "closed" | "verify" | "otp" | "details" | "success";

export default function TransferForm({
  tagId,
  owner,
}: {
  tagId: string;
  owner: PublicCurrentOwner;
}) {
  const [step, setStep] = useState<Step>("closed");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [currency, setCurrency] = useState(owner.currency);
  const [verification, setVerification] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [transferId, setTransferId] = useState("");
  const [otpEmailSent, setOtpEmailSent] = useState(false);
  const [acceptanceUrl, setAcceptanceUrl] = useState("");
  const [acceptanceEmailSent, setAcceptanceEmailSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");

  // Step 1 → 2: verify the owner email and send the identity code.
  async function handleVerifyOwner(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    setLoading(true);

    const res = await fetch("/api/transfer/initiate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tag_id: tagId, owner_email: ownerEmail }),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to send verification code");
      setLoading(false);
      return;
    }

    setOtpEmailSent(data.emailSent ?? false);
    setStep("otp");
    setLoading(false);
  }

  async function handleResendOtp(): Promise<boolean> {
    setError("");
    const res = await fetch("/api/transfer/resend-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tag_id: tagId, owner_email: ownerEmail }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok || !data) {
      setError(data?.error || "We couldn't send a new code. Try again.");
      return false;
    }

    setOtpEmailSent(data.emailSent ?? false);
    return true;
  }

  // Step 2 → 3: confirm the code, then collect recipient details.
  async function handleVerifyOtp(code: string): Promise<boolean> {
    setError("");
    const res = await fetch("/api/transfer/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: ownerEmail, code }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok || !data) {
      setError(data?.error || "We couldn't check that code. Try again.");
      return false;
    }

    setVerification(data.verification ?? "");
    setStep("details");
    return true;
  }

  // Step 3 → success: create the transfer and email the acceptance link.
  async function handleFinalize(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const res = await fetch("/api/transfer/finalize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tag_id: tagId,
        owner_email: ownerEmail,
        verification,
        recipient_name: recipientName,
        recipient_email: recipientEmail,
        sale_price: salePrice ? parseFloat(salePrice) : null,
        currency,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to complete transfer");
      setLoading(false);
      return;
    }

    setTransferId(data.transfer_id ?? "");
    setAcceptanceUrl(data.acceptanceUrl ?? "");
    setAcceptanceEmailSent(data.emailSent ?? false);
    setStep("success");
    setLoading(false);
  }

  function handleCopy() {
    if (!acceptanceUrl) return;
    navigator.clipboard.writeText(acceptanceUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  async function handleCancelFromSuccess() {
    setCancelError("");
    setCancelling(true);
    const res = await fetch("/api/transfer/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transfer_id: transferId, owner_email: ownerEmail }),
    });
    setCancelling(false);
    if (res.ok) {
      setStep("closed");
      setTransferId("");
      setAcceptanceUrl("");
    } else {
      const d = await res.json();
      setCancelError(d.error || "Failed to cancel transfer");
    }
  }

  if (step === "closed") {
    return (
      <section className={s.section} aria-label="Owner">
        <div className={`${s.panel} ${s.panelPad} ${s.owner}`}>
          <div style={{ minWidth: 0 }}>
            <p className={s.ownerLabel}>{owner.name ? "Owned by" : "Owner"}</p>
            <p className={s.ownerName}>{owner.name ?? PRIVATELY_OWNED}</p>
          </div>
          <button type="button" className={s.buttonQuiet} onClick={() => setStep("verify")}>
            <ArrowRightLeft size={15} aria-hidden />
            Pass it on
          </button>
        </div>
      </section>
    );
  }

  if (step === "success") {
    return (
      <section className={s.section} aria-live="polite">
        <div className={`${s.panel} ${s.panelPad}`}>
          <div className={`${s.notice} ${s.noticeOk}`}>
            <CheckCircle2 size={18} aria-hidden />
            <p>
              <strong>Transfer started.</strong>{" "}
              {acceptanceEmailSent
                ? `We've emailed ${recipientEmail}. The piece becomes theirs once they accept.`
                : `We couldn't email ${recipientEmail}, so send them the link below yourself. The piece becomes theirs once they accept.`}
            </p>
          </div>

          {!acceptanceEmailSent && acceptanceUrl && (
            <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 10 }}>
              <p className={s.label} style={{ margin: 0 }}>Their link to accept</p>
              <p className={s.linkBox}>{acceptanceUrl}</p>
              <button type="button" className={s.buttonQuiet} onClick={handleCopy} style={{ alignSelf: "flex-start" }}>
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          )}

          <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--edge)", display: "flex", flexDirection: "column", gap: 8 }}>
            {cancelError && <ErrorNote>{cancelError}</ErrorNote>}
            <button type="button" className={s.textButton} style={{ alignSelf: "flex-start", paddingLeft: 0 }} onClick={handleCancelFromSuccess} disabled={cancelling}>
              {cancelling ? "Cancelling" : "Cancel this transfer"}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const lead =
    step === "verify"
      ? "First we confirm you're the owner on the record."
      : step === "otp"
        ? owner.emailHint
          ? `We sent a 6-digit code to ${ownerEmail}.`
          : `If ${ownerEmail} is the owner's email, a 6-digit code is on its way.`
        : "You're confirmed. Who is the piece going to?";

  return (
    <section className={s.section} aria-labelledby="transfer-heading">
      <div className={`${s.panel} ${s.panelPad}`}>
        <h2 id="transfer-heading" className={s.formTitle}>Pass this piece on</h2>
        <p className={s.formLead}>{lead}</p>

        {step === "verify" && (
          <form onSubmit={handleVerifyOwner} className={s.form}>
            {error && <ErrorNote>{error}</ErrorNote>}
            <p className={s.formLead} style={{ margin: 0, fontSize: 14 }}>
              {owner.name && owner.emailHint ? (
                <>
                  The record lists <strong style={{ color: "var(--ink)" }}>{owner.name}</strong> at{" "}
                  <span style={{ fontFamily: "var(--mono)", fontSize: 13 }}>{owner.emailHint}</span>.
                </>
              ) : (
                "Use the email you claimed or received the piece with."
              )}
            </p>
            <div>
              <label htmlFor="owner-email" className={s.label}>Your email</label>
              <input id="owner-email" className={s.input} type="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} required autoComplete="email" inputMode="email" placeholder="The email on the record" />
            </div>
            <button type="submit" disabled={loading} className={s.button} style={{ marginTop: 4 }}>
              {loading && <Loader2 size={16} className={s.spin} aria-hidden />}
              {loading ? "Sending the code" : "Send me a code"}
            </button>
            <button type="button" className={s.textButton} onClick={() => { setStep("closed"); setError(""); }}>
              Not now
            </button>
          </form>
        )}

        {step === "otp" && (
          <>
            {!otpEmailSent && (
              <div className={`${s.notice} ${s.noticeWait}`} style={{ marginTop: 16 }}>
                <MailWarning size={17} aria-hidden />
                <p>
                  <strong>The code may not have arrived.</strong> Check your spam folder, or send a new one below.
                </p>
              </div>
            )}
            <CodeStep
              id="transfer-code"
              error={error}
              onCheck={handleVerifyOtp}
              onResend={handleResendOtp}
              onBack={() => { setStep("verify"); setError(""); }}
            />
          </>
        )}

        {step === "details" && (
          <form onSubmit={handleFinalize} className={s.form}>
            {error && <ErrorNote>{error}</ErrorNote>}
            <div>
              <label htmlFor="to-name" className={s.label}>Their full name</label>
              <input id="to-name" className={s.input} type="text" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} required maxLength={120} aria-describedby="to-name-hint" />
              <p id="to-name-hint" className={s.hint}>For their certificate. They check it, and choose whether it shows on the scan page, when they accept.</p>
            </div>
            <div>
              <label htmlFor="to-email" className={s.label}>Their email</label>
              <input id="to-email" className={s.input} type="email" value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} required inputMode="email" placeholder="name@example.com" />
            </div>
            <div>
              <label htmlFor="sale-price" className={s.label}>
                Sale price <span style={{ fontWeight: 400, color: "var(--quiet)" }}>(optional, only shown if both names are public)</span>
              </label>
              <div className={s.row}>
                <select aria-label="Currency" className={s.input} style={{ width: 96, flexShrink: 0, cursor: "pointer" }} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <input id="sale-price" className={s.input} type="number" inputMode="decimal" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} min="0" step="0.01" placeholder="0" />
              </div>
            </div>
            <button type="submit" disabled={loading} className={s.button} style={{ marginTop: 4 }}>
              {loading && <Loader2 size={16} className={s.spin} aria-hidden />}
              {loading ? "Starting the transfer" : "Send it to them"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
