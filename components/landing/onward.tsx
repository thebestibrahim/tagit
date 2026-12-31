import Link from "next/link";
import { PRIVATE_NAMES } from "./private-names";
import s from "./landing.module.css";

const WAYS = [
  { href: "/buyers", title: "For buyers", text: "Three things to look for on the page before you pay." },
  { href: "/owners", title: "For owners", text: PRIVATE_NAMES ? "Show that it is real, choose whether your name shows, and pass it on." : "Show that it is real, keep its story and pass it on." },
  { href: "/makers", title: "For makers", text: "Put your work on record, and see where it goes." },
  { href: "/tags-and-cards", title: "Tags and cards", text: "A small tag in the piece, or a metal card beside it." },
];

/** The way into the other pages. */
export function Onward() {
  return (
    <nav className={s.onward} aria-label="More about Tagit">
      {WAYS.map(({ href, title, text }) => (
        <Link key={href} href={href}>
          <h2>{title}</h2>
          <p>{text}</p>
        </Link>
      ))}
    </nav>
  );
}
