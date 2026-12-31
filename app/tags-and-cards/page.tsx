import Image from "next/image";
import { tenor } from "@/components/landing/font";
import { MetalCards } from "@/components/landing/metal-cards";
import { meta } from "@/components/landing/meta";
import { Questions } from "@/components/landing/questions";
import { Site } from "@/components/landing/site";
import tagBag from "@/components/landing/media/tag-bag.jpg";
import tagBook from "@/components/landing/media/tag-book.jpg";
import tagGown from "@/components/landing/media/tag-gown.jpg";
import tagPainting from "@/components/landing/media/tag-painting.jpg";
import s from "@/components/landing/landing.module.css";

export const metadata = meta("/tags-and-cards", "Tags and cards | Tagit", "A small tag in the piece, or an engraved metal card beside it. Both open the same page, with the same story on it.");

const TAGS = [
  { image: tagBag, alt: "A small gold tag stitched to tan leather, above the name Calder & Eze.", label: "Sewn into bags and shoes" },
  { image: tagGown, alt: "A small square tag sewn beneath a gown’s woven label.", label: "In the lining of clothing" },
  { image: tagPainting, alt: "A small gold tag on the back of a canvas, beside the gallery’s label.", label: "On the back of art" },
  { image: tagBook, alt: "A small gold tag inside the front cover of a book.", label: "Inside the cover of books" },
];

export default function TagsAndCardsPage() {
  return (
    <Site room="rust" here="/tags-and-cards">
      <section className={s.vault}>
        <div>
          <h1>A tag in the piece, or a card beside it</h1>
          <p>Both open the same page, with the same story on it. The maker chooses what suits the piece.</p>
        </div>
        <MetalCards font={tenor.style.fontFamily} />
      </section>

      <section className={s.tagged}>
        <div className={s.words}>
          <h2 className={s.big}>A tag is part of the piece</h2>
          <p>It is small, and it sits where a maker’s label would. Hold your phone close to it and the page opens.</p>
        </div>
        <ul className={s.tags}>
          {TAGS.map(({ image, alt, label }) => (
            <li key={label}>
              <Image src={image} alt={alt} quality={90} sizes="(max-width: 699px) 62vw, 34vw" />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={s.band}>
        <h2 className={s.big}>Which one suits the piece</h2>
        <ul className={s.list}>
          <li>
            <h3>A tag</h3>
            <p>For anything it can be sewn into or set in: clothing, bags, shoes, books, frames, furniture. It goes wherever the piece goes.</p>
          </li>
          <li>
            <h3>A card</h3>
            <p>For things too small for a tag, like jewellery, or too old to touch. It is metal, with the maker’s name cut into it. Lay it on your phone.</p>
          </li>
          <li>
            <h3>The two together</h3>
            <p>A tag in the piece and a card in the box. Either one opens the page.</p>
          </li>
        </ul>
      </section>

      <Questions ask={["download", "phone", "lost", "long"]} />
    </Site>
  );
}
