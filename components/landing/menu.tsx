"use client";

import Link from "next/link";
import { useRef } from "react";
import { Wordmark } from "@/components/ui/Wordmark";
import { PAGES } from "./rooms";
import s from "./landing.module.css";

/** The menu on narrow screens: every page, one under the other, over the whole screen. */
export function Menu({ here }: { here?: string }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const shut = () => sheet.current?.close();
  return (
    <div className={s.menu}>
      <button type="button" onClick={() => sheet.current?.showModal()}>Menu</button>
      <dialog ref={sheet} className={s.sheet} aria-label="Menu">
        <div className={s.sheetTop}>
          <Link href="/" className={s.logo} aria-label="Tagit, home" onClick={shut}>
            <Wordmark height={26} withIcon />
          </Link>
          <button type="button" onClick={shut}>Close</button>
        </div>
        <nav aria-label="Pages">
          {PAGES.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={href === here ? "page" : undefined} onClick={shut}>{label}</Link>
          ))}
        </nav>
        <div className={s.sheetFoot}>
          <Link className={s.button} href="/auth/register" onClick={shut}>Apply as a maker</Link>
          <Link className={s.plain} href="/auth/login" onClick={shut}>Sign in</Link>
        </div>
      </dialog>
    </div>
  );
}
