"use client";

import { useId } from "react";
import s from "./consumer.module.css";

/**
 * What the scan page says about the owner: a name of their choosing, or
 * nothing. The preview line is exactly what the page will show.
 */
export default function VisibilityChoice({
  legalName,
  displayName,
  onDisplayName,
  value,
  onChange,
}: {
  legalName: string;
  displayName: string;
  onDisplayName: (name: string) => void;
  value: boolean;
  onChange: (namePublic: boolean) => void;
}) {
  const id = useId();

  return (
    <fieldset className={s.choice}>
      <legend className={s.srOnly}>What people see when they scan this piece</legend>
      <div className={s.choiceOptions}>
        <div className={`${s.choiceCard} ${value ? s.choiceCardOn : ""}`}>
          <label className={s.choiceOption}>
            <input type="radio" name={id} checked={value} onChange={() => onChange(true)} />
            <span>
              <strong>Show my name</strong>
              <small>Your real name, or any name you like.</small>
            </span>
          </label>
          {value && (
            <div className={s.choiceField}>
              <label htmlFor={`${id}-name`} className={s.label}>Display name</label>
              <input
                id={`${id}-name`}
                className={s.input}
                type="text"
                value={displayName}
                onChange={(e) => onDisplayName(e.target.value)}
                // Empty isn't an option, so leaving it blank brings their name back.
                onBlur={() => !displayName.trim() && onDisplayName(legalName)}
                required
                maxLength={120}
                autoComplete="off"
              />
            </div>
          )}
        </div>
        <div className={`${s.choiceCard} ${value ? "" : s.choiceCardOn}`}>
          <label className={s.choiceOption}>
            <input type="radio" name={id} checked={!value} onChange={() => onChange(false)} />
            <span>
              <strong>Keep me private</strong>
              <small>People see that it&apos;s owned, but not by whom.</small>
            </span>
          </label>
        </div>
      </div>
      <div className={s.choicePreview}>
        <p className={s.ownerLabel}>On the scan page</p>
        <p className={s.ownerName}>{value ? `Owned by ${displayName.trim() || legalName}` : "Privately owned"}</p>
      </div>
      <p className={s.choiceNote}>
        Your certificate always uses your legal name{legalName.trim() ? <>, <strong>{legalName.trim()}</strong></> : null}. The brand, the other person in a transfer, and anyone who opens your certificate can see it.
      </p>
    </fieldset>
  );
}
