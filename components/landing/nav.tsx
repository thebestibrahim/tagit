import Link from "next/link";
import { Wordmark } from "@/components/ui/Wordmark";
import { Menu } from "./menu";
import { PAGES } from "./rooms";
import s from "./landing.module.css";

export function LandingNav({ here }: { here?: string }) {
  return (
    <header className={s.nav}>
      <Link href="/" className={s.logo} aria-label="Tagit, home">
        <Wordmark height={26} withIcon />
      </Link>
      <nav className={s.links} aria-label="Main">
        {PAGES.map(({ href, label }) => (
          <Link key={href} href={href} aria-current={href === here ? "page" : undefined}>{label}</Link>
        ))}
        <Link href="/auth/login">Sign in</Link>
      </nav>
      <Menu here={here} />
    </header>
  );
}
