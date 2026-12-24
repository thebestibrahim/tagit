"use client";

import { useId } from "react";
import s from "./consumer.module.css";

/**
 * "Who can see your name?" Two options and a live preview of the scan page's
 * owner line, so the owner sees the result before they commit to it.
 */
export default function VisibilityChoice({
  name,
  value,
  onChange,
}: {
  name: string;
  value: boolean;
  onChange: (namePublic: boolean) => void;
}) {
  const group = useId();
  const shownName = name.trim() || "Your name";
  const options = [
    { on: false, title: "Keep me private", note: "People see that it's owned, but not by whom." },
    { on: true, title: "Show my name", note: "Anyone who scans the tag sees your full name." },
  ];

  return (
    <fieldset className={s.choice}>
      <legend className={s.label}>When someone scans this piece</legend>
      <div className={s.choiceOptions}>
        {options.map((o) => (
          <label key={String(o.on)} className={`${s.choiceOption} ${value === o.on ? s.choiceOptionOn : ""}`}>
            <input type="radio" name={group} checked={value === o.on} onChange={() => onChange(o.on)} />
            <span>
              <strong>{o.title}</strong>
              <small>{o.note}</small>
            </span>
          </label>
        ))}
      </div>
      <div className={s.choicePreview} aria-live="polite">
        <p className={s.ownerLabel}>They&apos;ll see</p>
        <p className={s.ownerName}>{value ? `Owned by ${shownName}` : "Privately owned"}</p>
      </div>
      <p className={s.choiceNote}>
        Your full name is always on your certificate. The brand, whoever is on the other side of a transfer, and anyone who opens your certificate can see it.
      </p>
    </fieldset>
  );
}
