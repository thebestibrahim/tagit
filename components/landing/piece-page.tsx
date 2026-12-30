import Image from "next/image";
import type { Ref } from "react";
import type { Crop, Piece } from "./pieces";
import s from "./landing.module.css";

/** Draws part of a picture the way a sized, positioned background would. */
export function Cropped({ image, crop, alt = "", sizes, className }: { image: Piece["image"]; crop: Crop; alt?: string; sizes: string; className: string }) {
  return (
    <span className={className}>
      <Image src={image} alt={alt} quality={90} sizes={sizes} style={{ width: crop.width, left: crop.x, top: crop.y, transform: `translate(-${crop.x}, -${crop.y})` }} />
    </span>
  );
}

/** What a phone shows: whether it is real, who made it, its story, and where it has been. */
export function PiecePage({ piece, bought, ref, newest }: { piece: Piece; bought?: string | null; ref?: Ref<HTMLElement>; newest?: Ref<HTMLLIElement> }) {
  return (
    <article className={s.leaf} ref={ref} aria-label={`The page for ${piece.name}`}>
      <p className={s.verdict}>
        <strong>Authentic</strong>
        <span>Made by {piece.maker}</span>
      </p>
      <Cropped className={s.shot} image={piece.image} crop={piece.shot} sizes="900px" />
      <div className={s.inside}>
        <h3>{piece.name}</h3>
        <p className={s.what}>{piece.what}</p>
        <p className={s.story}>{piece.story}</p>
        <h4>Where it has been</h4>
        <ol>
          {piece.history.map(([who, when]) => (
            <li key={who + when}>
              <span>{who}</span>
              <span>{when}</span>
            </li>
          ))}
          {bought && (
            <li className={s.you} ref={newest}>
              <span>You</span>
              <span>{bought}</span>
            </li>
          )}
        </ol>
      </div>
    </article>
  );
}
