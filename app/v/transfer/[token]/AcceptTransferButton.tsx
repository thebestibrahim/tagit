"use client";

import { useState } from "react";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import s from "@/components/consumer/consumer.module.css";
import VisibilityChoice from "@/components/consumer/VisibilityChoice";

export default function AcceptTransferButton({
  acceptanceToken,
  recipientName,
}: {
  acceptanceToken: string;
  /** As the seller typed it; the recipient confirms or corrects it. */
  recipientName: string;
}) {
  const [name, setName] = useState(recipientName);
  const [namePublic, setNamePublic] = useState(true);
  // Null until they edit it, so it follows their legal name.
  const [editedName, setEditedName] = useState<string | null>(null);
  const displayName = editedName ?? name;
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const res = await fetch("/api/transfer/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acceptance_token: acceptanceToken, legal_name: name, name_public: namePublic, display_name: displayName }),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "We couldn't complete the transfer. Try again in a moment.");
      setLoading(false);
      return;
    }

    setDone(true);
    setLoading(false);
  }

  if (done) {
    return (
      <div className={`${s.notice} ${s.noticeOk}`} role="status">
        <CheckCircle2 size={18} aria-hidden />
        <p>
          <strong>It&apos;s yours.</strong>{" "}
          {namePublic ? `It now shows as owned by ${displayName.trim()}.` : "It now shows as privately owned."} Your certificate is on its way by email.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleAccept} className={s.form} style={{ marginTop: 0 }}>
      {error && (
        <div className={`${s.notice} ${s.noticeAlert}`} role="alert">
          <AlertCircle size={17} aria-hidden />
          <p>{error}</p>
        </div>
      )}
      <div>
        <label htmlFor="legal-name" className={s.label}>Full legal name</label>
        <input id="legal-name" className={s.input} type="text" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="name" aria-describedby="legal-name-hint" />
        <p id="legal-name-hint" className={s.hint}>This goes on your certificate, so check the spelling.</p>
      </div>
      <div>
        <p className={s.label}>What people see when they scan it</p>
        <VisibilityChoice legalName={name} displayName={displayName} onDisplayName={setEditedName} value={namePublic} onChange={setNamePublic} />
      </div>
      <button type="submit" disabled={loading} className={s.button} style={{ marginTop: 4 }}>
        {loading && <Loader2 size={16} className={s.spin} aria-hidden />}
        {loading ? "Adding you to the record" : "Accept the piece"}
      </button>
    </form>
  );
}
