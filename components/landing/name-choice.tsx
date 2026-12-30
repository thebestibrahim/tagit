"use client";

import { useState, type ReactNode } from "react";
import { Phone } from "./piece-page";
import { PIECES } from "./pieces";
import s from "./landing.module.css";

/** The last owner's line on the page, named or private. */
export function NameChoice({ children }: { children: ReactNode }) {
  const [named, setNamed] = useState(true);
  const piece = PIECES.gown;
  return (
    <section className={`${s.beside} ${s.paper}`}>
      <div>
        <h2 className={s.big}>Your name is your choice</h2>
        <p>Every owner decides for themselves, and can change their mind later. Try it, and watch the last line on the page.</p>
        <fieldset className={s.choice}>
          <legend>What the page says</legend>
          {[true, false].map((show) => (
            <label key={String(show)}>
              <input type="radio" name="shown" checked={named === show} onChange={() => setNamed(show)} />
              {show ? "Show my name" : "Say “Private owner”"}
            </label>
          ))}
        </fieldset>
      </div>
      <Phone piece={piece} last={named ? undefined : "Private owner"} />
      {children}
    </section>
  );
}
