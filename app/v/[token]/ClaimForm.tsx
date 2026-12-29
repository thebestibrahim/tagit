"use client";

import { useState } from "react";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import s from "@/components/consumer/consumer.module.css";
import VisibilityChoice from "@/components/consumer/VisibilityChoice";

type Step = "form" | "otp" | "choose" | "success";

export default function ClaimForm({
  tagId,
  productName,
}: {
  tagId: string;
  productName: string;
  /** Kept for callers; the theme now comes from the page's custom properties. */
  accent?: string;
  primary?: string;
}) {
  const [step, setStep] = useState<Step>("form");
  const [name, setName] = useState("");
  const [namePublic, setNamePublic] = useState(false);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [verification, setVerification] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const res = await fetch("/api/otp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, purpose: "claim" }),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "We couldn't send the code. Check the email and try again.");
      setLoading(false);
      return;
    }

    setStep("otp");
    setLoading(false);
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const res = await fetch("/api/claim/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code: otp }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error || "That code didn't work. Check it and try again.");
      return;
    }

    setVerification(data.verification);
    setStep("choose");
  }

  async function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const claimRes = await fetch("/api/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tag_id: tagId, claimant_name: name, claimant_email: email, verification, name_public: namePublic }),
    });

    const claimData = await claimRes.json();
    if (!claimRes.ok) {
      setError(claimData.error || "We couldn't submit your claim. Try again in a moment.");
      // The confirmation ran out: start again, with their details still filled in.
      if (claimRes.status === 403) {
        setOtp("");
        setStep("form");
      }
      setLoading(false);
      return;
    }

    setStep("success");
    setLoading(false);
  }

  if (step === "success") {
    return (
      <div className={`${s.notice} ${s.noticeOk}`} role="status" style={{ marginTop: 20 }}>
        <CheckCircle2 size={18} aria-hidden />
        <p>
          <strong>Your claim is in.</strong> The brand has 24 hours to confirm it, and we&apos;ll email {email} when they do. After that, scanning {productName} will show {namePublic ? "your name" : "that it's privately owned"}.
        </p>
      </div>
    );
  }

  return (
    <div>
      {step === "form" && (
        <form onSubmit={handleSendOtp} className={s.form}>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div>
            <label htmlFor="claim-name" className={s.label}>Your full legal name</label>
            <input id="claim-name" className={s.input} type="text" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="name" aria-describedby="claim-name-hint" />
            <p id="claim-name-hint" className={s.hint}>This goes on your certificate, so use your real name.</p>
          </div>
          <div>
            <label htmlFor="claim-email" className={s.label}>Email</label>
            <input id="claim-email" className={s.input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" inputMode="email" placeholder="you@example.com" />
          </div>
          <button type="submit" disabled={loading} className={s.button} style={{ marginTop: 4 }}>
            {loading && <Loader2 size={16} className={s.spin} aria-hidden />}
            {loading ? "Sending the code" : "Send me a code"}
          </button>
          <p className={s.fine}>
            By continuing you agree to the <a href="/terms" target="_blank" rel="noopener noreferrer">Terms</a> and{" "}
            <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>, including recording your approximate location from your IP address.
          </p>
        </form>
      )}

      {step === "otp" && (
        <form onSubmit={handleVerify} className={s.form}>
          <p className={s.formLead} style={{ margin: 0 }}>
            We sent a 6-digit code to <strong style={{ color: "var(--ink)" }}>{email}</strong>.
          </p>
          {error && <ErrorNote>{error}</ErrorNote>}
          <div>
            <label htmlFor="claim-code" className={s.label}>Code</label>
            <input
              id="claim-code"
              className={`${s.input} ${s.code}`}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
              required
              placeholder="000000"
            />
          </div>
          <button type="submit" disabled={loading || otp.length !== 6} className={s.button} style={{ marginTop: 4 }}>
            {loading && <Loader2 size={16} className={s.spin} aria-hidden />}
            {loading ? "Checking" : "Confirm it's me"}
          </button>
          <button type="button" className={s.textButton} onClick={() => { setStep("form"); setError(""); setOtp(""); }}>
            Use a different email
          </button>
        </form>
      )}

      {step === "choose" && (
        <form onSubmit={handleClaim} className={s.form}>
          <p className={s.formLead} style={{ margin: 0 }} role="status">
            You&apos;re confirmed. Choose what people see, then finish your claim.
          </p>
          {error && <ErrorNote>{error}</ErrorNote>}
          <VisibilityChoice name={name} value={namePublic} onChange={setNamePublic} />
          <button type="submit" disabled={loading} className={s.button} style={{ marginTop: 4 }}>
            {loading && <Loader2 size={16} className={s.spin} aria-hidden />}
            {loading ? "Submitting your claim" : "Claim this piece"}
          </button>
        </form>
      )}
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${s.notice} ${s.noticeAlert}`} role="alert">
      <AlertCircle size={17} aria-hidden />
      <p>{children}</p>
    </div>
  );
}
