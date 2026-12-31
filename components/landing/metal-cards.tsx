"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { Metal, MetalCards as Cards } from "./metal";
import still from "./media/cards.webp";
import s from "./landing.module.css";

const METALS: { key: Metal; label: string }[] = [
  { key: "gold", label: "Gold" },
  { key: "black", label: "Black" },
  { key: "silver", label: "Silver" },
];

const EXAMPLE = "Maison Lagos";

/** The card that goes with a piece: pick its metal, see a name cut into it. */
export function MetalCards({ font }: { font: string }) {
  const [metal, setMetal] = useState<Metal>("gold");
  const [name, setName] = useState("");
  const table = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cards = useRef<Cards | null>(null);
  // What the cards should show, for when they arrive after the visitor has started.
  const latest = useRef({ metal, name });

  useEffect(() => {
    latest.current = { metal, name };
    cards.current?.choose(metal);
    cards.current?.engrave(name.trim() || EXAMPLE);
  }, [metal, name]);

  // The live cards replace the still picture once they are close and ready.
  useEffect(() => {
    const box = table.current;
    const surface = canvas.current;
    if (!box || !surface) return;
    let gone = false;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        import("./metal").then(({ createMetalCards }) => {
          if (gone) return;
          const made = createMetalCards(surface, { font, line: "Emerald ring, 2024", onLost: () => box.removeAttribute("data-live") });
          if (!made) return;
          cards.current = made;
          made.choose(latest.current.metal);
          made.engrave(latest.current.name.trim() || EXAMPLE);
          box.setAttribute("data-live", "");
        }).catch(() => {});
      },
      { rootMargin: "60% 0%" },
    );
    near.observe(box);
    return () => {
      gone = true;
      near.disconnect();
      cards.current?.destroy();
      cards.current = null;
      box.removeAttribute("data-live");
    };
  }, [font]);

  const alt = "Three metal cards, gold, black and silver, engraved with a maker's name.";
  return (
    <div className={s.card}>
      <div className={s.table} ref={table}>
        <canvas ref={canvas} role="img" aria-label={alt} />
        <Image src={still} alt={alt} sizes="(max-width: 1099px) 92vw, 48vw" />
      </div>
      <div className={s.cardBar}>
        <div className={s.metals} role="group" aria-label="Choose a metal">
          {METALS.map(({ key, label }) => (
            <button key={key} type="button" data-metal={key} aria-pressed={metal === key} onClick={() => setMetal(key)}>
              <i aria-hidden />
              {label}
            </button>
          ))}
        </div>
        <label className={s.engrave}>
          <span>See your name on it</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={26} placeholder={EXAMPLE} autoComplete="off" spellCheck={false} />
        </label>
      </div>
    </div>
  );
}
