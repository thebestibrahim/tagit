import Image from "next/image";
import type { ReactNode, Ref } from "react";
import type { Crop, Piece } from "./pieces";
import { edges } from "./walls";
import s from "./landing.module.css";

/** Draws part of a picture the way a sized, positioned background would. */
export function Cropped({ image, crop, alt = "", sizes, quality = 90, className }: { image: Piece["image"]; crop: Crop; alt?: string; sizes: string; quality?: 75 | 90; className: string }) {
  return (
    <span className={className}>
      <Image src={image} alt={alt} quality={quality} sizes={sizes} style={{ width: crop.width, left: crop.x, top: crop.y, transform: `translate(-${crop.x}, -${crop.y})` }} />
    </span>
  );
}

export function Tick() {
  return (
    <svg className={s.tick} viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="12" fill="#e3be78" />
      <path d="m7 12.4 3.4 3.4L17 9" fill="none" stroke="#1f1609" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** What a phone shows: whether it is real, who made it, its story, and where it has been. */
export function PiecePage({ piece, bought, last, ref, newest, children }: { piece: Piece; bought?: string | null; /** Names the last owner differently. */ last?: string; ref?: Ref<HTMLElement>; newest?: Ref<HTMLLIElement>; children?: ReactNode }) {
  const end = piece.history.length - 1;
  return (
    <article className={s.leaf} ref={ref} aria-label={`The page for ${piece.name}`} data-room={piece.room} style={edges(piece.wall)}>
      <p className={s.verdict}>
        <Tick />
        <strong>Authentic</strong>
        <span>Made by {piece.maker}</span>
      </p>
      <Cropped className={s.shot} image={piece.image} crop={piece.shot} sizes="900px" />
      <div className={s.inside}>
        <p className={s.name}>{piece.name}</p>
        <p className={s.what}>{piece.what}</p>
        <p className={s.story}>{piece.story}</p>
        <p className={s.where}>Where it has been</p>
        <ol>
          {piece.history.map(([who, when], i) => (
            <li key={who + when}>
              <span>{i === end && last ? last : who}</span>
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
        {children}
      </div>
    </article>
  );
}

/** A phone with the page of a piece on it. */
export function Phone({ piece, last, className = "" }: { piece: Piece; last?: string; className?: string }) {
  return (
    <div className={`${s.stand} ${className}`} data-room={piece.room}>
      <div className={s.shell}>
        <div className={s.glass}>
          <PiecePage piece={piece} last={last} />
        </div>
      </div>
    </div>
  );
}
