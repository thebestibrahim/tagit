"use client";

import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import s from "@/components/consumer/consumer.module.css";
import CodeStep from "@/components/consumer/CodeStep";
import VisibilityChoice from "@/components/consumer/VisibilityChoice";
import { useRouter } from "next/navigation";
import { ErrorNote } from "./ClaimForm";

type Step = "closed" | "email" | "code" | "choose" | "saved";

/** Lets anyone on the record, past or present, change whether their name shows. */
export default function VisibilityManager({ tagId }: { tagId: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("closed");
  const [email, setEmail] = useState("");
  const [verification, setVerification] = useState("");
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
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

  const sendCode = async () => !!(await post("/code", {}));

  async function submitEmail(e: React.FormEvent) {
    e.preventDefault();
    if (await sendCode()) setStep("code");
  }

  async function checkCode(code: string): Promise<boolean> {
    const data = await post("/verify", { code });
    if (!data) return false;
    setVerification(data.verification);
    setName(data.name);
    setDisplayName(data.display_name);
    setNamePublic(data.name_public);
    setStep("choose");
    return true;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (await post("", { verification, name_public: namePublic, display_name: displayName })) {
      setStep("saved");
      router.refresh();
    }
  }

  if (step === "closed") {
    return (
      <div style={{ padding: "14px 20px 0", textAlign: "center" }}>
        <button type="button" className={s.textButton} onClick={() => setStep("email")}>
          On this record? Change the name people see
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
            {namePublic ? `This piece now shows as owned by ${displayName.trim()}.` : "This piece now shows as privately owned."}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className={s.section} aria-labelledby="visibility-heading">
      <div className={`${s.panel} ${s.panelPad}`}>
        <h2 id="visibility-heading" className={s.formTitle}>
          {step === "code" ? "Check your email" : "What people see"}
        </h2>

        {step === "email" && (
          <form onSubmit={submitEmail} className={s.form}>
            <p className={s.formLead} style={{ margin: 0 }}>
              First we confirm it&apos;s you, with a code to the email you used for this piece.
            </p>
            {error && <ErrorNote>{error}</ErrorNote>}
            <div>
              <label htmlFor="visibility-email" className={s.label}>Your email</label>
              <input id="visibility-email" className={s.input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" inputMode="email" placeholder="The email on the record" />
            </div>
            <Submit loading={loading} busy="Sending the code">Email me a code</Submit>
            <button type="button" className={s.textButton} onClick={() => { setStep("closed"); setError(""); }}>
              Not now
            </button>
          </form>
        )}

        {step === "code" && (
          <>
            <p className={s.formLead}>
              If <strong className={s.strong}>{email}</strong> is on this piece&apos;s record, a 6-digit code is on its way.
            </p>
            <CodeStep
              id="visibility-code"
              error={error}
              onCheck={checkCode}
              onResend={sendCode}
              onBack={() => { setStep("email"); setError(""); }}
            />
          </>
        )}

        {step === "choose" && (
          <form onSubmit={save} className={s.form}>
            {error && <ErrorNote>{error}</ErrorNote>}
            <VisibilityChoice legalName={name} displayName={displayName} onDisplayName={setDisplayName} value={namePublic} onChange={setNamePublic} />
            <Submit loading={loading} busy="Saving">Save</Submit>
          </form>
        )}
      </div>
    </section>
  );
}

function Submit({
  loading,
  busy,
  children,
}: {
  loading: boolean;
  busy: string;
  children: React.ReactNode;
}) {
  return (
    <button type="submit" disabled={loading} className={s.button} style={{ marginTop: 4 }}>
      {loading && <Loader2 size={16} className={s.spin} aria-hidden />}
      {loading ? busy : children}
    </button>
  );
}
