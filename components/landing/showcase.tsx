"use client";

import Image, { getImageProps } from "next/image";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { flushSync } from "react-dom";
import { TagitMarkGlyph } from "@/components/ui/TagitMarkGlyph";
import type { DepthScene } from "./depth-scene";
import { meet, type Cast, type Way } from "./meeting";
import { Cropped, PiecePage, Tick } from "./piece-page";
import { ORDER, PIECES, type Piece, type PieceKey } from "./pieces";
import { edges } from "./walls";
import shelf from "./media/shelf.jpg";
import shelfTall from "./media/shelf-tall.jpg";
import s from "./landing.module.css";

/** The piece someone sees if they scroll on without choosing. Its room is a different colour from the first screen. */
const OPENS_ON: PieceKey = "gown";
const EASE = "cubic-bezier(.55,0,.15,1)";
const media = (query: string) => typeof window !== "undefined" && window.matchMedia(query).matches;
const isCalm = () => media("(prefers-reduced-motion: reduce)");
/** Same rule as the stylesheet: the picture, page and words sit one under the other. */
const isStacked = () => media("(max-aspect-ratio: 29/20), (max-width: 1099px)");

/** All five pieces on one shelf: a row on wide screens, a group on narrow ones. */
function Shelf() {
  const alt = "A painting, a book, a gown, a ring in its box and a bag, standing together in a green room.";
  const wide = getImageProps({ src: shelf, alt, quality: 90, sizes: "100vw" }).props;
  const tall = getImageProps({ src: shelfTall, alt, quality: 90, sizes: "100vw", loading: "eager", fetchPriority: "high" }).props;
  return (
    <picture>
      <source media="(min-aspect-ratio: 29/20) and (min-width: 1100px)" srcSet={wide.srcSet} sizes={wide.sizes} width={wide.width} height={wide.height} />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt comes with the spread props */}
      <img {...tall} />
    </picture>
  );
}

/** The phone before anything has touched it. */
function Shut({ ref }: { ref: Ref<SVGSVGElement> }) {
  return (
    <div className={s.shut} aria-hidden>
      <svg viewBox="0 0 307 307" ref={ref}>
        <TagitMarkGlyph cx={153.5} cy={153.5} size={307} />
      </svg>
    </div>
  );
}

/**
 * The first two screens. Five pieces to choose from, then the chosen one with
 * its story and the page a phone opens. The card comes to the phone; the phone
 * goes to the tag.
 */
export function Showcase({ children }: { children: ReactNode }) {
  const [now, setNow] = useState<PieceKey>(OPENS_ON);
  /** The month the visitor "bought" the piece, or null. */
  const [bought, setBought] = useState<string | null>(null);
  /** Pictures already asked for. They stay on the page so changing back is instant. */
  const [loaded, setLoaded] = useState<PieceKey[]>([OPENS_ON]);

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
  // On narrow screens the page is laid out in full, so a small phone stands in the picture instead.
  const hand = useRef<HTMLDivElement>(null);
  const handShell = useRef<HTMLDivElement>(null);
  const handLeaf = useRef<HTMLDivElement>(null);
  const handMark = useRef<SVGSVGElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLElement>(null);
  const stand = useRef<HTMLImageElement>(null);
  const near = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const running = useRef<Animation[]>([]);
  const turn = useRef(0);
  /** For people who prefer no movement: the close view of the tag simply shows. */
  const [close, setClose] = useState(false);
  const newest = useRef<HTMLLIElement>(null);
  const scene = useRef<DepthScene | null>(null);
  const met = useRef(false);

  const piece: Piece = PIECES[now];
  const warm = (key: PieceKey) => setLoaded((have) => (have.includes(key) ? have : [...have, key]));

  /** Plays the card coming to the phone, or the phone going to the tag, and then the page opens. */
  const play = useCallback(async (key: PieceKey, way: Way, arriving: boolean) => {
    const mine = ++turn.current;
    running.current.forEach((a) => a.cancel());
    running.current = [];
    scene.current?.hold(false);
    const { tag }: Piece = PIECES[key];
    setClose(isCalm() && way === "tag" && met.current && !arriving);
    if (isCalm()) return;
    const small = isStacked();
    const [home, body, glyph, page] = small ? [hand, handShell, handMark, handLeaf].map((ref) => ref.current) : [phone, shell, mark, leaf].map((ref) => ref.current);
    const cast = { stage: stage.current, frame: frame.current, set: set.current, home, body, mark: glyph, card: card.current, shade: shade.current, empty: stand.current, close: near.current, ring: ring.current, page, sheet: leaf.current };
    if (Object.values(cast).some((el) => !el)) return;

    // The page stays shut until its pictures are here. On a very slow line it just opens.
    stage.current?.setAttribute("data-shut", "");
    const wanted = way === "card" ? [stand.current, card.current?.querySelector("img")] : [near.current?.querySelector("img")];
    let ready = false;
    await Promise.race([
      Promise.all(wanted.map((image) => image?.decode())).then(() => { ready = true; }, () => {}),
      new Promise((done) => setTimeout(done, 1800)),
    ]);
    if (mine !== turn.current) return;
    stage.current?.removeAttribute("data-shut");
    if (!ready) return;
    if (way === "card") scene.current?.hold(true);
    running.current = meet(way, cast as Cast, { arriving, small, spot: tag?.spot });
    await Promise.allSettled(running.current.map((a) => a.finished));
    if (mine === turn.current) scene.current?.hold(false);
  }, []);
  useEffect(() => () => { turn.current++; }, []);

  function show(key: PieceKey) {
    setNow(key);
    setBought(null);
    warm(key);
  }

  function choose(key: PieceKey) {
    if (key === now) return;
    met.current = true;
    flushSync(() => show(key));
    play(key, PIECES[key].first, false);
  }

  /** From the first screen: its room dissolves into the room of the chosen piece. */
  function open(key: PieceKey) {
    met.current = true;
    const jump = () => {
      flushSync(() => show(key));
      stage.current?.scrollIntoView({ behavior: "instant", block: "start" });
    };
    const settle = () => {
      play(key, PIECES[key].first, true);
      tabs.current[key]?.focus({ preventScroll: true });
    };
    const home = phone.current;
    if (isCalm() || !document.startViewTransition || !home) {
      jump();
      settle();
      return;
    }
    if (!isStacked()) home.style.visibility = "hidden";
    const change = document.startViewTransition(async () => {
      jump();
      // The page is held still here, so never wait long for a slow connection.
      await Promise.race([pictures.current[key]?.decode().catch(() => {}), new Promise((done) => setTimeout(done, 700))]);
    });
    change.finished.finally(() => {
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

  // Someone who only scrolls sees it happen once, as they arrive.
  useEffect(() => {
    const target = frame.current;
    if (!target) return;
    const arrive = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !met.current) {
          met.current = true;
          play(OPENS_ON, PIECES[OPENS_ON].first, true);
        }
        if (met.current) arrive.disconnect();
      },
      { threshold: 0.55 },
    );
    arrive.observe(target);
    return () => arrive.disconnect();
  }, [play]);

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

  const explain = bought
    ? `The owner confirms it, you accept, and you are added after ${lastOwner === "Private owner" ? "the last owner" : lastOwner}. Everything before you stays on the page.`
    : null;
  const passOn = (
    <button className={s.button} type="button" onClick={pass}>
      {bought ? "Go back" : "See it change hands"}
    </button>
  );

  return (
    <>
      <section className={s.hero} style={{ ...edges("shelf"), ...edges("shelf-tall", "tall-") }} aria-label="Choose a piece">
        <div className={s.intro}>{children}</div>
        <div className={s.shelf}>
          <Shelf />
          <div className={s.picks}>
            {ORDER.map((key) => (
              <button key={key} type="button" data-piece={key} onClick={() => open(key)} onPointerEnter={() => warm(key)} onFocus={() => warm(key)}>
                <span>{PIECES[key].label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className={s.stage} id="pieces" ref={stage} data-room={piece.room} style={edges(now)} aria-label="The piece and its page">
        <div className={s.tabs} role="group" aria-label="Choose another piece" onKeyDown={onKeyDown}>
          {ORDER.map((key) => (
            <button key={key} type="button" aria-pressed={key === now} ref={(el) => { tabs.current[key] = el; }} onClick={() => choose(key)} onPointerEnter={() => warm(key)} onFocus={() => warm(key)}>
              {PIECES[key].label}
            </button>
          ))}
        </div>

        <div className={s.picture} ref={frame}>
          <div className={s.wall}>
            <Image key={now} src={piece.image} alt="" fill sizes="(max-width: 1099px) 120px, 640px" />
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
                loading={key === OPENS_ON ? "lazy" : "eager"}
                sizes="(max-width: 1099px) 118vw, 80vw"
              />
            ))}
            <canvas ref={canvas} aria-hidden />
            <div className={s.drawn}>
              <Image key={now} ref={stand} className={s.bare} src={piece.stand} alt="" quality={90} sizes="(max-width: 1099px) 70vw, 46vw" />
            </div>
          </div>
          <div className={s.near} ref={near} data-on={close || undefined}>
            {piece.tag && <Image key={now} src={piece.tag.image} alt={close ? piece.tag.alt : ""} quality={90} sizes="100vw" />}
            <span ref={ring} />
          </div>
          <div className={s.hand} ref={hand} aria-hidden>
            <div className={s.shell} ref={handShell}>
              <div className={s.glass}>
                <Shut ref={handMark} />
                <div className={s.peek} ref={handLeaf}>
                  <Tick />
                  <strong>Authentic</strong>
                  <Cropped className={s.shot} image={piece.image} crop={piece.thumb} sizes="400px" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className={s.lower}>
          <div className={s.tell}>
            <h2 aria-live="polite">{bought ? "Now it is yours" : piece.headline}</h2>
            <div className={s.why}>
              <p aria-live="polite">{explain ?? piece.why}</p>
              {passOn}
            </div>
            <div className={s.way}>
              <p>{piece.tag ? "Two ways to open its page" : "Too small for a tag, so it has a card"}</p>
              {piece.tag && (
                <button type="button" onClick={() => play(now, "tag", false)}>
                  <Cropped className={s.close} image={piece.tag.image} crop={piece.tag.thumb} sizes="480px" />
                  <span>{piece.tag.label}</span>
                </button>
              )}
              <button type="button" onClick={() => play(now, "card", false)}>
                <span className={s.close}>
                  <Image className={s.loose} src={piece.card} alt="" sizes="100px" />
                </span>
                <span>The card beside it</span>
              </button>
            </div>
          </div>

          <div className={s.phone} ref={phone}>
            <div className={s.shell} ref={shell}>
              <div className={s.glass}>
                <Shut ref={mark} />
                <PiecePage piece={piece} bought={bought} ref={leaf} newest={newest}>
                  {/* On narrow screens the page is laid out in full, and the button belongs to its list of owners. */}
                  <div className={s.passHere}>
                    {explain && <p>{explain}</p>}
                    {passOn}
                  </div>
                </PiecePage>
              </div>
            </div>
          </div>
        </div>

        <div className={s.courier} ref={card} aria-hidden>
          <i ref={shade} />
          <Image key={now} src={piece.card} alt="" quality={90} sizes="(max-width: 1099px) 170px, 380px" />
        </div>
      </section>
    </>
  );
}
