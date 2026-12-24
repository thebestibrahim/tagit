"use client";

import { useState } from "react";
import { Wordmark } from "@/components/ui/Wordmark";
import { api } from "./api";

export function SignIn({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setNote(null);
    try {
      await fn();
    } catch (err) {
      setNote({ text: (err as Error).message, bad: true });
    }
    setBusy(false);
  }

  const request = () =>
    run(async () => {
      await api("/auth/request", "POST", { email });
      setCode("");
      setSent(true);
      setNote({ text: `We sent a 6-digit code to ${email.trim().toLowerCase()}.`, bad: false });
    });

  const verify = () =>
    run(async () => {
      await api("/auth/verify", "POST", { email, code });
      window.location.assign(next); // full load, so the server sees the new session
      await new Promise(() => {}); // stay busy until the page changes
    });

  return (
    <main className="td-signin">
      <form
        className="td-signin-card"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void (sent ? verify() : request());
        }}
      >
        <Wordmark height={22} withIcon />
        <h1 className="page-title">Tagit Docs</h1>
        <p className="page-desc">{sent ? "Enter the code from your email." : "Sign in with your Tagit email. We’ll send you a code."}</p>
        {sent ? (
          <label className="td-field">
            Code
            <input
              key="code"
              className="td-input td-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              autoFocus
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
        ) : (
          <label className="td-field">
            Email
            <input
              key="email"
              className="td-input"
              type="email"
              autoComplete="email"
              placeholder="you@tagitlux.com"
              autoFocus
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        <p role="status" className={note?.bad ? "td-note td-bad" : "td-note"}>
          {note?.text}
        </p>
        <button className="td-btn td-primary td-wide" disabled={busy}>
          {busy ? "One moment…" : sent ? "Sign in" : "Email me a code"}
        </button>
        {sent && (
          <div className="td-row td-between">
            <button type="button" className="td-link" disabled={busy} onClick={() => (setSent(false), setNote(null))}>
              Use another email
            </button>
            <button type="button" className="td-link" disabled={busy} onClick={request}>
              Send a new code
            </button>
          </div>
        )}
      </form>
    </main>
  );
}
