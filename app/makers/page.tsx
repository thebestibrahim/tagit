import Image from "next/image";
import Link from "next/link";
import { meta } from "@/components/landing/meta";
import { Opening } from "@/components/landing/opening";
import { Phone } from "@/components/landing/piece-page";
import { ORDER, PIECES, type PieceKey } from "@/components/landing/pieces";
import { Questions } from "@/components/landing/questions";
import { Site } from "@/components/landing/site";
import { edges } from "@/components/landing/walls";
import makers from "@/components/landing/media/makers.jpg";
import s from "@/components/landing/landing.module.css";

export const metadata = meta("/makers", "For makers | Tagit", "Give every piece you make a page of its own: who made it, its story and who has owned it.");

const KIND: Record<PieceKey, string> = { painting: "Art", book: "Books", gown: "Clothing", ring: "Jewellery", bag: "Bags" };

export default function MakersPage() {
  return (
    <Site room="blue" here="/makers">
      <Opening title="Give every piece you make a page of its own" wall="makers" image={makers} side="right" alt="A gown, a book, a ring in its box, a painting and a bag standing together in a blue room.">
        <p>It says the piece is yours, tells its story, and stays with it when it is sold.</p>
        <Link className={s.button} href="/auth/register">Apply as a maker</Link>
      </Opening>

      <section className={`${s.beside} ${s.paper}`}>
        <div>
          <h2 className={s.big}>You write it, and it stays with the piece</h2>
          <p>This is what someone sees when they open the page of a painting.</p>
        </div>
        <Phone piece={PIECES.painting} />
        <ul className={s.list}>
          <li>
            <h3>You write the page</h3>
            <p>The words, the photographs and the colours are yours.</p>
          </li>
          <li>
            <h3>You say who the first owner is</h3>
            <p>They ask to be named, and you confirm it.</p>
          </li>
          <li>
            <h3>You know where your work is</h3>
            <p>See who has each piece, and which countries it is looked up in.</p>
          </li>
        </ul>
      </section>

      <section className={s.band}>
        <div>
          <h2 className={s.big}>How to join</h2>
          <p className={s.lead}>We are taking on our first makers.</p>
        </div>
        <ol className={s.list}>
          <li>
            <b>1</b>
            <h3>Apply</h3>
            <p>Tell us what you make and how many in a year. We check who you are, send you a price and reply within 24 hours.</p>
          </li>
          <li>
            <b>2</b>
            <h3>Add your pieces</h3>
            <p>Write the page for each one: its photographs, its story and when you made it.</p>
          </li>
          <li>
            <b>3</b>
            <h3>Order tags or cards</h3>
            <p>They usually take 5 to 10 working days. Put one with each piece, and its page opens.</p>
          </li>
        </ol>
      </section>

      <section className={s.kinds}>
        <div>
          <h2 className={s.big}>Anything with a history worth knowing</h2>
          <p>New work, or something old that a dealer or a gallery wants to put on record.</p>
        </div>
        <ul>
          {ORDER.map((key) => (
            <li key={key} data-room={PIECES[key].room} style={edges(key)}>
              <h3>{KIND[key]}</h3>
              <span className={s.doorway}>
                <Image src={PIECES[key].image} alt={PIECES[key].alt} quality={90} sizes="(max-width: 699px) 100vw, 36vw" />
              </span>
            </li>
          ))}
        </ul>
      </section>

      <Questions ask={["join", "cost", "long", "old"]} />
    </Site>
  );
}
