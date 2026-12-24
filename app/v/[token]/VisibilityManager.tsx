"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import s from "@/components/consumer/consumer.module.css";
import VisibilityChoice from "@/components/consumer/VisibilityChoice";
import { useRouter } from "next/navigation";
import { ErrorNote } from "./ClaimForm";

type Step = "closed" | "email" | "code" | "choose" | "saved";

/** Lets anyone on the record, past or present, change whether their name shows. */
export default function VisibilityManager({ tagId }: { tagId: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("closed");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [verification, setVerification] = useState("");
  const [name, setName] = useState("");
  const [namePublic, setNamePublic] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function post(path: string, body: object) {
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`/api/ownership/visibility${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag_id: tagId, email, ...body }),
      });
      const data = await res.json();
      if (res.ok) return data;
      setError(data.error || "Something went wrong. Try again.");
    } catch {
      setError("We couldn't reach Tagit. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
    return null;
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (await post("/code", {})) {
      setCode("");
      setStep("code");
    }
  }

  async function checkCode(e: React.FormEvent) {
    e.preventDefault();
    const data = await post("/verify", { code });
    if (!data) return;
    setVerification(data.verification);
    setName(data.name);
    setNamePublic(data.name_public);
    setStep("choose");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (await post("", { verification, name_public: namePublic })) {
      setStep("saved");
      router.refresh();
    }
  }

  if (step === "closed") {
    return (
      <div style={{ padding: "14px 20px 0", textAlign: "center" }}>
        <button type="button" className={s.textButton} onClick={() => setStep("email")}>
          On this record? Choose who sees your name
        </button>
      </div>
    );
  }

  if (step === "saved") {
    return (
      <section className={s.section}>
        <div className={`${s.notice} ${s.noticeOk}`} role="status">
          <CheckCircle2 size={18} aria-hidden />
          <p>
            <strong>Saved.</strong>{" "}
            {namePublic ? "Your name now shows when this piece is scanned." : "Your name no longer shows when this piece is scanned."}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className={s.section} aria-labelledby="visibility-heading">
      <div className={`${s.panel} ${s.panelPad}`}>
        <h2 id="visibility-heading" className={s.formTitle}>Who sees your name</h2>

        {step === "email" && (
          <form onSubmit={sendCode} className={s.form}>
            <p className={s.formLead} style={{ margin: 0 }}>
              First we confirm it&apos;s you, with a code to the email you used for this piece.
            </p>
            {error && <ErrorNote>{error}</ErrorNote>}
            <div>
              <label htmlFor="visibility-email" className={s.label}>Your email</label>
              <input id="visibility-email" className={s.input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" inputMode="email" placeholder="The email on the record" />
            </div>
            <Submit loading={loading} busy="Sending the code">Send me a code</Submit>
            <button type="button" className={s.textButton} onClick={() => { setStep("closed"); setError(""); }}>
              Not now
            </button>
          </form>
        )}

        {step === "code" && (
          <form onSubmit={checkCode} className={s.form}>
            <p className={s.formLead} style={{ margin: 0 }}>
              If <strong style={{ color: "var(--ink)" }}>{email}</strong> is on this piece&apos;s record, a 6-digit code is on its way.
            </p>
            {error && <ErrorNote>{error}</ErrorNote>}
            <div>
              <label htmlFor="visibility-code" className={s.label}>Code</label>
              <input
                id="visibility-code"
                className={`${s.input} ${s.code}`}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                required
                placeholder="000000"
              />
            </div>
            <Submit loading={loading} disabled={code.length !== 6} busy="Checking">Confirm it&apos;s me</Submit>
            <button type="button" className={s.textButton} onClick={() => { setStep("email"); setError(""); }}>
              Go back
            </button>
          </form>
        )}

        {step === "choose" && (
          <form onSubmit={save} className={s.form}>
            {error && <ErrorNote>{error}</ErrorNote>}
            <VisibilityChoice name={name} value={namePublic} onChange={setNamePublic} />
            <Submit loading={loading} busy="Saving">Save</Submit>
          </form>
        )}
      </div>
    </section>
  );
}

function Submit({
  loading,
  disabled,
  busy,
  children,
}: {
  loading: boolean;
  disabled?: boolean;
  busy: string;
  children: React.ReactNode;
}) {
  return (
    <button type="submit" disabled={loading || disabled} className={s.button} style={{ marginTop: 4 }}>
      {loading && <Loader2 size={16} className={s.spin} aria-hidden />}
      {loading ? busy : children}
    </button>
  );
}
