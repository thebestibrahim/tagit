import Link from "next/link";
import s from "./landing.module.css";

export function LandingFooter() {
  return (
    <footer className={s.footer}>
      <Link href="/auth/login">Sign in</Link>
      <Link href="/privacy">Privacy</Link>
      <Link href="/terms">Terms</Link>
      <a href="mailto:business@tagitlux.com">Contact</a>
      <span>The pieces, makers and owners shown are examples. Tagit, {new Date().getFullYear()}</span>
    </footer>
  );
}
