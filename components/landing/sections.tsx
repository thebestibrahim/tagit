import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { MetalCards } from "./metal-cards";
import { PiecePage } from "./piece-page";
import { PIECES } from "./pieces";
import closeGown from "./media/close-gown.jpg";
import tagBag from "./media/tag-bag.jpg";
import tagBook from "./media/tag-book.jpg";
import tagGown from "./media/tag-gown.jpg";
import tagPainting from "./media/tag-painting.jpg";
import together from "./media/together.jpg";
import togetherTall from "./media/together-tall.jpg";
import s from "./landing.module.css";

/** Three things a buyer can check. Every one of them works this way today. */
export function HowToBeSure() {
  return (
    <section className={s.sure} id="sure">
      <div className={s.sureWords}>
        <h2 className={s.big}>How to be sure before you buy</h2>
        <p>Open the page of the piece and look for three things.</p>
        {/* The page itself, so the three things can be found on it. */}
        <div className={s.example}>
          <div className={s.stand}>
            <div className={s.shell}>
              <div className={s.glass}>
                <PiecePage piece={PIECES.gown} />
              </div>
            </div>
          </div>
        </div>
      </div>
      <ol className={s.checks}>
        <li>
          <Image src={closeGown} alt="The lining of a plum gown, with a small tag sewn beneath the maker’s label." quality={90} sizes="(max-width: 1099px) 100vw, 64vw" />
          <div>
            <h3>It says Authentic</h3>
            <p>That is the first word on the page. It means the piece is on record here, and the maker put it there.</p>
          </div>
        </li>
        <li>
          <h3>It names the maker</h3>
          <p>We check who a maker is before they can add anything. Nobody else can write the page for their pieces.</p>
        </li>
        <li>
          <h3>The seller can pass it on</h3>
          <p>Only the owner on record can do that. Ask them to do it while you are together, and your name goes on next.</p>
        </li>
      </ol>
    </section>
  );
}

const TAGS = [
  { image: tagBag, alt: "A small gold tag stitched to tan leather, above the name Calder & Eze.", label: "Sewn into a bag" },
  { image: tagGown, alt: "A small square tag sewn beneath a gown’s woven label.", label: "In the lining of a gown" },
  { image: tagPainting, alt: "A small gold tag on the back of a canvas, beside the gallery’s label.", label: "On the back of a painting" },
  { image: tagBook, alt: "A small gold tag inside the front cover of a book.", label: "Inside the cover of a book" },
];

export function TagsAndCards({ font }: { font: string }) {
  return (
    <section className={s.ways} id="ways">
      <div className={s.waysWords}>
        <h2 className={s.big}>A tag in the piece, or a card beside it</h2>
        <p>Both open the same page, with the same story on it. The maker chooses what suits the piece. Some use the two together.</p>
      </div>
      <ul className={s.tags}>
        {TAGS.map(({ image, alt, label }) => (
          <li key={label}>
            <Image src={image} alt={alt} quality={90} sizes="(max-width: 1099px) 60vw, 34vw" />
            <span>{label}</span>
          </li>
        ))}
      </ul>
      <MetalCards font={font} />
    </section>
  );
}

const MAKERS = [
  ["You write the page", "The words, the photographs and the colours are yours."],
  ["You say who the first owner is", "They ask to be named, and you confirm it."],
  ["You know where your work is", "See who has each piece, and which countries it is looked up in."],
];
const OWNERS = [
  ["You can show it is real", "Who made it, and when, is there for anyone you want to show."],
  ["Your name is your choice", "Put it on the page, or have the page say “Private owner”."],
  ["The story goes with it", "Sell it or give it away, and the next owner is added after you."],
];

function Reasons({ items }: { items: string[][] }) {
  return (
    <ul>
      {items.map(([title, text]) => (
        <li key={title}>
          <h3>{title}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ul>
  );
}

/** The pieces stand between the people who made them and the people who have them. */
export function MakersAndOwners() {
  const alt = "A gown, a book, a ring, a painting and a bag standing together.";
  const wide = getImageProps({ src: together, alt, quality: 90, sizes: "100vw" }).props;
  const { srcSet: tall, ...rest } = getImageProps({ src: togetherTall, alt, quality: 90, sizes: "100vw" }).props;
  return (
    <section className={s.sides} id="makers">
      <picture>
        <source media="(min-width: 700px)" srcSet={wide.srcSet} sizes={wide.sizes} width={wide.width} height={wide.height} />
        <source srcSet={tall} sizes="100vw" />
        {/* eslint-disable-next-line jsx-a11y/alt-text -- alt comes with the spread props */}
        <img {...rest} />
      </picture>
      <div className={s.makers}>
        <h2>For makers</h2>
        <Reasons items={MAKERS} />
      </div>
      <div className={s.owners}>
        <h2>For owners</h2>
        <Reasons items={OWNERS} />
      </div>
    </section>
  );
}

const QUESTIONS = [
  ["Do I have to download anything?", "No. Hold your phone to the tag, or lay the card on your phone, and the page opens by itself."],
  ["Will my phone work?", "iPhones from 2018 onwards do, and so do most Android phones."],
  ["What does it cost?", "Nothing, if you own a piece or are thinking of buying one. Makers pay for the pieces they make."],
  ["What if the tag or card is lost?", "The story is not lost with it. We keep the record, so write to the maker or to us."],
  ["Can something old have a page?", "Yes. A dealer or a gallery can put it on record, along with what is known about its past."],
  ["What can have a page?", "Art, jewellery, clothing, bags, books, watches. Anything with a history worth knowing."],
];

export function Closing() {
  return (
    <section className={s.closing}>
      <div className={s.questions}>
        <h2 className={s.big}>Questions</h2>
        <dl>
          {QUESTIONS.map(([question, answer]) => (
            <div key={question}>
              <dt>{question}</dt>
              <dd>{answer}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={s.apply}>
        <Image src={tagBag} alt="" quality={90} sizes="(max-width: 1099px) 100vw, 36vw" />
        <h2>If you make things worth keeping, put them on record</h2>
        <div>
          <p>
            We are taking on our first makers. Tell us what you make and how many in a year, and we will send you a price. We reply within 24 hours.
          </p>
          <Link className={s.button} href="/auth/register">Apply as a maker</Link>
          <p className={s.write}>
            Or write to <a href="mailto:business@tagitlux.com">business@tagitlux.com</a>
          </p>
        </div>
      </div>
    </section>
  );
}
