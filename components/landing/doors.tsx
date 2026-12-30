import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import type { Room } from "./rooms";
import { edges, type Walled } from "./walls";
import bag from "./media/bag.jpg";
import book from "./media/book.jpg";
import gown from "./media/gown.jpg";
import makers from "./media/makers.jpg";
import s from "./landing.module.css";

const DOORS: { href: string; title: string; text: string; room: Room; wall: Walled; image: StaticImageData; side?: "right" }[] = [
  { href: "/buyers", title: "For buyers", text: "Three things to look for on the page before you pay.", room: "burgundy", wall: "bag", image: bag },
  { href: "/makers", title: "For makers", text: "Put your work on record, and see where it goes.", room: "blue", wall: "makers", image: makers, side: "right" },
  { href: "/owners", title: "For owners", text: "Show that it is real, choose whether your name shows, and pass it on.", room: "saffron", wall: "gown", image: gown },
  { href: "/tags-and-cards", title: "Tags and cards", text: "A small tag in the piece, or a metal card beside it.", room: "rust", wall: "book", image: book },
];

/** The way into the other pages, each painted the colour of the room behind it. */
export function Doors() {
  return (
    <nav className={s.doors} aria-label="More about Tagit">
      {DOORS.map(({ href, title, text, room, wall, image, side }) => (
        <Link key={href} href={href} className={s.door} data-room={room} data-side={side} style={edges(wall)}>
          <div>
            <h2>{title}</h2>
            <p>{text}</p>
          </div>
          <span className={s.doorway}>
            <Image src={image} alt="" quality={90} sizes="(max-width: 1099px) 86vw, 44vw" />
          </span>
        </Link>
      ))}
    </nav>
  );
}
