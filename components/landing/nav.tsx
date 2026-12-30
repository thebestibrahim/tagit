import Link from "next/link";
import { Wordmark } from "@/components/ui/Wordmark";
import s from "./landing.module.css";

export function LandingNav() {
  return (
    <nav className={s.nav} aria-label="Main">
      <Link href="/" className={s.logo}>
        <Wordmark height={26} withIcon />
      </Link>
      <div>
        <a className={s.quiet} href="#sure">How to be sure</a>
        <a className={s.quiet} href="#ways">Tags and cards</a>
        <a className={s.quiet} href="#makers">Makers and owners</a>
        <Link href="/auth/login">Sign in</Link>
      </div>
    </nav>
  );
}
