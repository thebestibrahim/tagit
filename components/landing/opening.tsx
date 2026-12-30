import Image, { type StaticImageData } from "next/image";
import type { ReactNode } from "react";
import { edges, type Walled } from "./walls";
import s from "./landing.module.css";

/** The first screen of a page: the piece in its room, and the words on the bare wall beside it. */
export function Opening({ title, wall, image, alt, side = "left", children }: { title: string; wall: Walled; image: StaticImageData; alt: string; /** Where the piece stands. */ side?: "left" | "right"; children: ReactNode }) {
  return (
    <section className={s.opening} style={edges(wall)} data-side={side}>
      <div>
        <h1>{title}</h1>
        {children}
      </div>
      <Image src={image} alt={alt} quality={90} preload sizes="(max-width: 1099px) 164vw, 100vw" />
    </section>
  );
}
