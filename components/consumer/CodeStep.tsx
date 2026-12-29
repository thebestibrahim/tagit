"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import s from "./consumer.module.css";

const LENGTH = 6;
const RESEND_WAIT = 30;

/**
 * Enter the 6-digit code we emailed. Checks itself on the last digit, clears
 * after a wrong one, and offers a new code once the first has had time to land.
 *
 * One real input sits over six drawn boxes, so paste, autofill and screen
 * readers all treat it as the single field it is.
 */
export default function CodeStep({
  id,
  error,
  onCheck,
  onResend,
  onBack,
  backLabel = "Use a different email",
}: {
  id: string;
  error: string;
  /** Resolves false if the code was refused. */
  onCheck: (code: string) => Promise<boolean>;
  /** Resolves false if a new code couldn't be sent. */
  onResend: () => Promise<boolean>;
  onBack: () => void;
  backLabel?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);
  const [resent, setResent] = useState(false);
  const [wait, setWait] = useState(RESEND_WAIT);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function check(value: string) {
    if (checking) return;
    setChecking(true);
    const accepted = await onCheck(value).catch(() => false);
    setChecking(false);
    if (!accepted) {
      setCode("");
      input.current?.focus();
    }
  }

  async function resend() {
    setSending(true);
    setResent(false);
    const sent = await onResend().catch(() => false);
    setSending(false);
    if (sent) {
      setResent(true);
      setCode("");
      setWait(RESEND_WAIT);
      input.current?.focus();
    }
  }

  return (
    <form
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === LENGTH) check(code);
      }}
    >
      <div>
        <label htmlFor={id} className={s.srOnly}>6-digit code</label>
        <div className={`${s.codeBoxes} ${error ? s.codeBoxesBad : ""}`}>
          <input
            ref={input}
            id={id}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={LENGTH}
            value={code}
            readOnly={checking}
            autoFocus
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => {
              const next = e.target.value.replace(/\D/g, "").slice(0, LENGTH);
              setCode(next);
              if (next.length === LENGTH) check(next);
            }}
            // Keep typing at the end: the boxes don't show a caret mid-code.
            onSelect={(e) => {
              const el = e.currentTarget;
              if (el.selectionStart === el.selectionEnd) el.setSelectionRange(el.value.length, el.value.length);
            }}
          />
          {Array.from({ length: LENGTH }, (_, i) => (
            <span key={i} aria-hidden data-active={i === Math.min(code.length, LENGTH - 1) || undefined}>
              {code[i] ?? ""}
            </span>
          ))}
        </div>
        {error && (
          <p id={`${id}-error`} className={s.fieldError} role="alert">
            <AlertCircle size={15} aria-hidden />
            {error}
          </p>
        )}
      </div>

      <button type="submit" disabled={checking || code.length !== LENGTH} className={s.button}>
        {checking && <Loader2 size={16} className={s.spin} aria-hidden />}
        {checking ? "Checking" : "Continue"}
      </button>

      <div className={s.codeFoot}>
        <button type="button" className={s.textButton} onClick={onBack}>{backLabel}</button>
        <button type="button" className={s.textButton} onClick={resend} disabled={sending || wait > 0}>
          {sending ? "Sending" : wait > 0 ? `New code in ${wait}s` : "Send a new code"}
        </button>
      </div>
      <p className={s.srOnly} role="status">{resent ? "We sent a new code." : ""}</p>
    </form>
  );
}
