"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { TagitMarkGlyph } from "@/components/ui/TagitMarkGlyph";
import type { DepthScene } from "./depth-scene";
import { Cropped, PiecePage } from "./piece-page";
import { ORDER, PIECES, type Piece, type PieceKey } from "./pieces";
import s from "./landing.module.css";

const EASE = "cubic-bezier(.55,0,.15,1)";
const media = (query: string) => typeof window !== "undefined" && window.matchMedia(query).matches;
const isCalm = () => media("(prefers-reduced-motion: reduce)");
/** Same rule as the stylesheet: the picture, page and words sit one under the other. */
const isStacked = () => media("(max-aspect-ratio: 29/20), (max-width: 1099px)");

const colours = (piece: Piece) =>
  ({ "--house": piece.house, "--on": piece.on, "--back": piece.on === "#fff" ? "#17201d" : "#fff" }) as CSSProperties;

/**
 * The first two screens. Five pieces to choose from, then the chosen one with
 * its story, its tag or card, and the page a phone opens, all at once.
 */
export function Showcase({ children }: { children: ReactNode }) {
  const [now, setNow] = useState<PieceKey>("ring");
  /** The month the visitor "bought" the piece, or null. */
  const [bought, setBought] = useState<string | null>(null);
  /** Pictures already asked for. They stay on the page so changing back is instant. */
  const [loaded, setLoaded] = useState<PieceKey[]>(["ring"]);

  const windows = useRef<Partial<Record<PieceKey, HTMLButtonElement | null>>>({});
  const tabs = useRef<Partial<Record<PieceKey, HTMLButtonElement | null>>>({});
  const pictures = useRef<Partial<Record<PieceKey, HTMLImageElement | null>>>({});
  const stage = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const set = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const leaf = useRef<HTMLElement>(null);
  const mark = useRef<SVGSVGElement>(null);
  const newest = useRef<HTMLLIElement>(null);
  const scene = useRef<DepthScene | null>(null);
  const met = useRef(false);

  const piece: Piece = PIECES[now];
  const warm = (key: PieceKey) => setLoaded((have) => (have.includes(key) ? have : [...have, key]));

  /** The phone goes to the card, touches it, and comes back with the page open. */
  const touch = useCallback((arriving: boolean) => {
    const [body, page, glyph, box, home] = [shell.current, leaf.current, mark.current, set.current, phone.current];
    if (!body || !page || !glyph || !box || !home || isCalm()) return;
    for (const el of [body, page, glyph]) el.getAnimations().forEach((a) => a.cancel());
    let there = "translateY(18px)";
    if (!isStacked()) {
      const a = box.getBoundingClientRect();
      const b = home.getBoundingClientRect();
      const wide = Math.max(a.width, (a.height * 16) / 9);
      there = `translate(${a.left + wide * 0.555 - b.left - b.width * 0.3}px, ${a.top + a.height * 0.74 - b.top}px) rotate(-7deg)`;
    }
    const duration = 1900;
    body.animate(
      [
        { transform: arriving ? "translate(24px, 110%)" : "none" },
        { transform: there, offset: 0.42, easing: "linear" },
        { transform: there, offset: 0.56, easing: EASE },
        { transform: "none" },
      ],
      { duration, easing: EASE, fill: "backwards" },
    );
    page.animate(
      [{ clipPath: "circle(0 at 50% 50%)" }, { clipPath: "circle(0 at 50% 50%)", offset: 0.56, easing: EASE }, { clipPath: "circle(120% at 50% 50%)" }],
      { duration, fill: "backwards" },
    );
    glyph.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1)", offset: 0.42 }, { transform: "scale(1.28)", offset: 0.5 }, { transform: "scale(1)", offset: 0.6 }, { transform: "scale(1)" }],
      { duration },
    );
  }, []);

  function show(key: PieceKey) {
    setNow(key);
    setBought(null);
    warm(key);
  }

  function choose(key: PieceKey) {
    if (key === now) return;
    show(key);
    touch(false);
  }

  /** From the first screen: the chosen window grows into the full picture. */
  function open(key: PieceKey) {
    met.current = true;
    const jump = () => {
      flushSync(() => show(key));
      (isStacked() ? frame.current : stage.current)?.scrollIntoView({ behavior: "instant", block: "start" });
    };
    const settle = () => {
      touch(true);
      tabs.current[key]?.focus({ preventScroll: true });
    };
    const from = windows.current[key]?.querySelector("img");
    const to = frame.current;
    const home = phone.current;
    if (isCalm() || !document.startViewTransition || !from || !to || !home) {
      jump();
      settle();
      return;
    }
    from.style.viewTransitionName = "piece";
    home.style.visibility = "hidden";
    const change = document.startViewTransition(async () => {
      from.style.viewTransitionName = "";
      jump();
      to.style.viewTransitionName = "piece";
      // The page is held still here, so never wait long for a slow connection.
      await Promise.race([pictures.current[key]?.decode().catch(() => {}), new Promise((done) => setTimeout(done, 700))]);
    });
    change.finished.finally(() => {
      to.style.viewTransitionName = "";
      home.style.visibility = "";
      settle();
    });
  }

  function onKeyDown(e: KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = ORDER[(ORDER.indexOf(now) + step + ORDER.length) % ORDER.length];
    choose(next);
    tabs.current[next]?.focus();
  }

  function pass() {
    setBought(bought ? null : new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" }));
  }

  // The new owner's line slides in under the others.
  useEffect(() => {
    if (!bought || !newest.current) return;
    if (isStacked()) newest.current.scrollIntoView({ behavior: isCalm() ? "auto" : "smooth", block: "nearest" });
    if (!isCalm()) newest.current.animate([{ transform: "translateX(100%)" }, { transform: "none" }], { duration: 700, easing: EASE });
  }, [bought]);

  // Someone who only scrolls sees the phone touch the card once, as they arrive.
  useEffect(() => {
    const target = frame.current;
    if (!target) return;
    const arrive = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !met.current) {
          met.current = true;
          touch(true);
        }
        if (met.current) arrive.disconnect();
      },
      { threshold: 0.55 },
    );
    arrive.observe(target);
    return () => arrive.disconnect();
  }, [touch]);

  // On screens wider than the picture, its bare wall fades into the backdrop.
  useEffect(() => {
    const [outer, inner] = [frame.current, set.current];
    if (!outer || !inner) return;
    const sizer = new ResizeObserver(() => outer.toggleAttribute("data-wide", outer.clientWidth > inner.clientWidth + 2));
    sizer.observe(outer);
    return () => sizer.disconnect();
  }, []);

  // Depth is an extra. It loads when the stage is near, and only if it can run.
  const wanted = useRef<PieceKey>(now);
  useEffect(() => {
    wanted.current = now;
    const image = pictures.current[now];
    if (image) scene.current?.show(now, image);
  }, [now]);
  useEffect(() => {
    const [target, surface] = [frame.current, canvas.current];
    if (!target || !surface || isCalm()) return;
    let gone = false;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        import("./depth-scene").then(({ createDepthScene }) => {
          if (gone) return;
          scene.current = createDepthScene(surface);
          const image = pictures.current[wanted.current];
          if (image) scene.current?.show(wanted.current, image);
        }).catch(() => {});
      },
      { rootMargin: "40% 0%" },
    );
    near.observe(target);
    return () => {
      gone = true;
      near.disconnect();
      scene.current?.destroy();
      scene.current = null;
    };
  }, []);

  const lastOwner = piece.history[piece.history.length - 1][0];

  return (
    <>
      <section className={s.room} aria-label="Choose a piece">
        {children}
        {ORDER.map((key) => {
          const p: Piece = PIECES[key];
          return (
            <button key={key} type="button" className={s.window} style={colours(p)} ref={(el) => { windows.current[key] = el; }} onClick={() => open(key)} onPointerEnter={() => warm(key)} onFocus={() => warm(key)}>
              <Image src={p.image} alt={p.alt} quality={90} loading="eager" fetchPriority={key === "ring" ? "high" : undefined} sizes="(max-width: 699px) 92vw, (max-width: 1099px) 90vw, 54vw" />
              <span>{p.label}</span>
            </button>
          );
        })}
      </section>

      <section className={s.stage} id="pieces" ref={stage} style={colours(piece)} aria-label="The piece and its page">
        <div className={s.picture} ref={frame}>
          <div className={s.wall}>
            <Image key={now} src={piece.image} alt="" fill sizes="200px" />
          </div>
          <div className={s.set} ref={set}>
            {loaded.map((key) => (
              <Image
                key={key}
                ref={(el) => { pictures.current[key] = el; }}
                src={PIECES[key].image}
                quality={90}
                alt={key === now ? PIECES[key].alt : ""}
                aria-hidden={key !== now}
                data-now={key === now || undefined}
                loading={key === "ring" ? "lazy" : "eager"}
                sizes="100vw"
              />
            ))}
            <canvas ref={canvas} aria-hidden />
          </div>
        </div>

        <div className={s.lower}>
          <div className={s.tell}>
            <div aria-live="polite">
              <h2>{bought ? "Now it is yours" : piece.headline}</h2>
              <p>
                {bought
                  ? `The owner confirms it, you accept, and you are added after ${lastOwner === "Private owner" ? "the last owner" : lastOwner}. Everything before you stays on the page.`
                  : piece.why}
              </p>
            </div>
            <div className={s.way}>
              <Cropped className={s.close} image={piece.close.image} crop={piece.close.crop} alt={piece.close.alt} sizes={`${Math.round(parseFloat(piece.close.crop.width) * 1.12)}px`} />
              <p>{piece.way}</p>
            </div>
            <button className={s.button} type="button" onClick={pass}>
              {bought ? "Go back" : "Make it yours"}
            </button>
          </div>

          <div className={s.phone} ref={phone}>
            <div className={s.shell} ref={shell}>
              <div className={s.glass}>
                <div className={s.shut} aria-hidden>
                  <svg viewBox="0 0 307 307" ref={mark}>
                    <TagitMarkGlyph cx={153.5} cy={153.5} size={307} />
                  </svg>
                </div>
                <PiecePage piece={piece} bought={bought} ref={leaf} newest={newest} />
              </div>
            </div>
          </div>
        </div>

        <div className={s.tabs} role="group" aria-label="Choose another piece" onKeyDown={onKeyDown}>
          {ORDER.map((key) => {
            const p: Piece = PIECES[key];
            return (
              <button key={key} type="button" style={colours(p)} aria-pressed={key === now} ref={(el) => { tabs.current[key] = el; }} onClick={() => choose(key)} onPointerEnter={() => warm(key)} onFocus={() => warm(key)}>
                <Cropped className={s.thumb} image={p.image} crop={p.thumb} sizes="280px" />
                <span>{p.label}</span>
              </button>
            );
          })}
        </div>
      </section>
    </>
  );
}
