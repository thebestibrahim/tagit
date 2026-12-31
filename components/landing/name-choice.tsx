"use client";

import { useState, type ReactNode } from "react";
import { Phone } from "./piece-page";
import { PIECES } from "./pieces";
import { PRIVATE_NAMES } from "./private-names";
import s from "./landing.module.css";

/** The last owner's line on the page, named or private. */
export function NameChoice({ children }: { children: ReactNode }) {
  const [named, setNamed] = useState(true);
  const piece = PIECES.gown;
  return (
    <section className={`${s.beside} ${s.paper}`}>
      <div>
        {PRIVATE_NAMES ? (
          <>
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
          </>
        ) : (
          <>
            <h2 className={s.big}>Your name goes on its page</h2>
            <p>Once you are confirmed as the owner, your name and the date are added after the last owner’s. Anyone who opens the page can see them.</p>
          </>
        )}
      </div>
      <Phone piece={piece} last={named ? undefined : "Private owner"} />
      {children}
    </section>
  );
}
