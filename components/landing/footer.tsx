import Link from "next/link";
import { PAGES } from "./rooms";
import s from "./landing.module.css";

export function LandingFooter() {
  return (
    <footer className={s.footer}>
      <nav aria-label="All pages">
        {PAGES.map(({ href, label }) => (
          <Link key={href} href={href}>{label}</Link>
        ))}
        <Link href="/auth/login">Sign in</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </nav>
      <p>The pieces, makers and owners shown are examples. Tagit, {new Date().getFullYear()}</p>
    </footer>
  );
}
