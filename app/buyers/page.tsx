import type { CSSProperties } from "react";
import { meta } from "@/components/landing/meta";
import { Opening } from "@/components/landing/opening";
import { Phone, Tick } from "@/components/landing/piece-page";
import { PIECES } from "@/components/landing/pieces";
import { Questions } from "@/components/landing/questions";
import { Site } from "@/components/landing/site";
import bag from "@/components/landing/media/bag.jpg";
import s from "@/components/landing/landing.module.css";

export const metadata = meta("/buyers", "How to be sure before you buy | Tagit", "Open the page of the piece and look for three things: it says Authentic, it names the maker, and the seller can pass it on.");

/** How far down the phone the line is that a point is about. */
const at = (top: string) => ({ "--at": top }) as CSSProperties;

const piece = PIECES.bag;
const [owner, since] = piece.history[piece.history.length - 1];

export default function BuyersPage() {
  return (
    <Site room="burgundy" here="/buyers">
      <Opening title="How to be sure before you buy" wall="bag" image={bag} alt={piece.alt}>
        <p>Hold your phone to the tag, or lay the card on your phone. The page of the piece opens. Then look for three things.</p>
      </Opening>

      <section className={`${s.sure} ${s.paper}`}>
        <div className={s.pointed}>
          <Phone piece={piece} />
          <ol className={s.points}>
            <li style={at("5.4%")}>
              <div className={s.slip} aria-hidden><Tick /><strong>Authentic</strong></div>
              <h2>It says Authentic</h2>
              <p>That is the first word on the page. It means the piece is on record here, and the maker put it there.</p>
            </li>
            <li style={at("9.9%")}>
              <div className={s.slip} aria-hidden><span>Made by {piece.maker}</span></div>
              <h2>It names the maker</h2>
              <p>We check who a maker is before they can add anything. Nobody else can write the page for their pieces.</p>
            </li>
            <li style={at("90.8%")}>
              <div className={s.slip} aria-hidden><span>{owner}</span><span>{since}</span></div>
              <h2>The seller can pass it on</h2>
              <p>Only the owner on record can do that. Ask them to do it while you are together, and your name goes on next.</p>
            </li>
          </ol>
        </div>
      </section>

      <section className={s.band}>
        <h2 className={s.big}>When to wait before you pay</h2>
        <ul className={s.list}>
          <li>
            <h3>The page does not open</h3>
            <p>Ask the maker about the piece first. If you cannot reach them, write to us.</p>
          </li>
          <li>
            <h3>It names a different maker</h3>
            <p>The maker on the page should be the one you were told about.</p>
          </li>
          <li>
            <h3>The seller cannot pass it on</h3>
            <p>Then they may not be the owner on record. Ask them who is.</p>
          </li>
        </ul>
      </section>

      <Questions ask={["download", "phone", "cost", "lost"]} />
    </Site>
  );
}
