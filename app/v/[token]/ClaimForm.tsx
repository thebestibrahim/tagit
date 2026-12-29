"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import s from "@/components/consumer/consumer.module.css";
import CodeStep from "@/components/consumer/CodeStep";
import VisibilityChoice from "@/components/consumer/VisibilityChoice";

type Step = "form" | "otp" | "choose" | "success";

export default function ClaimForm({
  tagId,
  productName,
}: {
  tagId: string;
  productName: string;
}) {
  const [step, setStep] = useState<Step>("form");
  const [name, setName] = useState("");
  const [namePublic, setNamePublic] = useState(true);
  // Null until they edit it, so it follows their legal name.
  const [editedName, setEditedName] = useState<string | null>(null);
  const displayName = editedName ?? name;
  const [email, setEmail] = useState("");
  const [verification, setVerification] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Each step replaces the last, so take screen readers to its heading. The
  // code step focuses its own field.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step === "choose" || step === "success") heading.current?.focus();
  }, [step]);

  async function sendCode(): Promise<boolean> {
    setError("");
    const res = await fetch("/api/otp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, purpose: "claim" }),
    }).catch(() => null);
    if (res?.ok) return true;
    const data = await res?.json().catch(() => null);
    setError(data?.error || "We couldn't send the code. Check your connection and try again.");
    return false;
  }

  async function handleDetails(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    if (await sendCode()) setStep("otp");
    setLoading(false);
  }

  async function checkCode(code: string): Promise<boolean> {
    setError("");
    const res = await fetch("/api/claim/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok || !data) {
      setError(data?.error || "We couldn't check that code. Try again.");
      return false;
    }
    setVerification(data.verification);
    setStep("choose");
    return true;
  }

  async function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const claimRes = await fetch("/api/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tag_id: tagId, claimant_name: name, claimant_email: email, verification, name_public: namePublic, display_name: displayName }),
    });

    const claimData = await claimRes.json();
    if (!claimRes.ok) {
      setError(claimData.error || "We couldn't submit your claim. Try again in a moment.");
      // The confirmation ran out: start again, with their details still filled in.
      if (claimRes.status === 403) {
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
      <div role="status">
        <CheckCircle2 size={26} strokeWidth={1.6} aria-hidden style={{ color: "var(--ok)", marginBottom: 12 }} />
        <h2 id="claim-heading" ref={heading} tabIndex={-1} className={s.formTitle}>Your claim is in</h2>
        <p className={s.formLead}>
          The brand has 24 hours to confirm it. We&apos;ll email <strong className={s.strong}>{email}</strong> when they do.
        </p>
        <p className={s.formLead}>
          After that, {productName} will show as{" "}
          <strong className={s.strong}>{namePublic ? `owned by ${displayName.trim()}` : "privately owned"}</strong> when it&apos;s scanned.
        </p>
      </div>
    );
  }

  const stepNumber = { form: 1, otp: 2, choose: 3 }[step];

  return (
    <div>
      <div className={s.steps} role="img" aria-label={`Step ${stepNumber} of 3`}>
        {[1, 2, 3].map((n) => <span key={n} data-done={n <= stepNumber || undefined} />)}
      </div>

      {step === "form" && (
        <>
          <h2 id="claim-heading" className={s.formTitle}>Is this yours?</h2>
          <p className={s.formLead}>Add yourself to its record as the owner.</p>
          <form onSubmit={handleDetails} className={s.form}>
            {error && <ErrorNote>{error}</ErrorNote>}
            <div>
              <label htmlFor="claim-name" className={s.label}>Full legal name</label>
              <input id="claim-name" className={s.input} type="text" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="name" aria-describedby="claim-name-hint" />
              <p id="claim-name-hint" className={s.hint}>For your certificate. You choose what the public sees later.</p>
            </div>
            <div>
              <label htmlFor="claim-email" className={s.label}>Email</label>
              <input id="claim-email" className={s.input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" inputMode="email" />
            </div>
            <button type="submit" disabled={loading} className={s.button} style={{ marginTop: 4 }}>
              {loading && <Loader2 size={16} className={s.spin} aria-hidden />}
              {loading ? "Sending your code" : "Email me a code"}
            </button>
            <p className={s.fine}>
              By continuing you agree to the <a href="/terms" target="_blank" rel="noopener noreferrer">Terms</a> and{" "}
              <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>, including recording your approximate location from your IP address.
            </p>
          </form>
        </>
      )}

      {step === "otp" && (
        <>
          <h2 id="claim-heading" className={s.formTitle}>Check your email</h2>
          <p className={s.formLead}>
            Enter the 6-digit code we sent to <strong className={s.strong}>{email}</strong>.
          </p>
          <CodeStep
            id="claim-code"
            error={error}
            onCheck={checkCode}
            onResend={sendCode}
            onBack={() => { setStep("form"); setError(""); }}
          />
        </>
      )}

      {step === "choose" && (
        <>
          <h2 id="claim-heading" ref={heading} tabIndex={-1} className={s.formTitle}>What should people see?</h2>
          <p className={s.formLead}>This shows when anyone scans the piece. You can change it later.</p>
          <form onSubmit={handleClaim} className={s.form}>
            {error && <ErrorNote>{error}</ErrorNote>}
            <VisibilityChoice legalName={name} displayName={displayName} onDisplayName={setEditedName} value={namePublic} onChange={setNamePublic} />
            <button type="submit" disabled={loading} className={s.button} style={{ marginTop: 4 }}>
              {loading && <Loader2 size={16} className={s.spin} aria-hidden />}
              {loading ? "Submitting your claim" : "Claim this piece"}
            </button>
          </form>
        </>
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
