"use client";

import Image, { getImageProps } from "next/image";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref, type TouchEvent } from "react";
import { TagitMarkGlyph } from "@/components/ui/TagitMarkGlyph";
import { createCamera, type Camera } from "./camera";
import { CUTS } from "./cuts";
import { GREEN } from "./green";
import { meet, type Cast, type Way } from "./meeting";
import { Cropped, PiecePage, Tick } from "./piece-page";
import { ORDER, PIECES, type Piece, type PieceKey } from "./pieces";
import room from "./media/room.jpg";
import bareStand from "./media/stand.webp";
import s from "./landing.module.css";

/** The piece the camera walks up to if someone scrolls on without choosing. */
const OPENS_ON: PieceKey = "gown";
const EASE = "cubic-bezier(.55,0,.15,1)";
const media = (query: string) => typeof window !== "undefined" && window.matchMedia(query).matches;
const isCalm = () => media("(prefers-reduced-motion: reduce)");
/** Same rule as the stylesheet: the piece, its page and the words sit one under the other. */
const isStacked = () => media("(max-aspect-ratio: 5/4), (max-width: 1099px)");

/** Hands the stylesheet the measurements it needs to stand a cut-out on its own foot. */
function foot(key: PieceKey) {
  const { x, y, h, wide } = CUTS[key];
  return { "--ax": x, "--ay": y, "--ratio": ((2 * wide) / h).toFixed(4) } as CSSProperties;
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
 * One green room with five pieces in it. Scrolling walks up to one of them, and
 * its card, its story and the page a phone opens come up in front. The card
 * comes to the phone; the phone goes to the tag.
 */
export function Showcase({ children }: { children: ReactNode }) {
  const [now, setNow] = useState<PieceKey>(OPENS_ON);
  /** The pieces the camera has been sent to. The others are small on the screen, so a small picture will do. */
  const [seen, setSeen] = useState<PieceKey[]>([OPENS_ON]);
  /** The month the visitor "bought" the piece, or null. */
  const [bought, setBought] = useState<string | null>(null);

  const tabs = useRef<Partial<Record<PieceKey, HTMLButtonElement | null>>>({});
  const names = useRef<Partial<Record<PieceKey, HTMLButtonElement | null>>>({});
  const cuts = useRef<Partial<Record<PieceKey, HTMLImageElement | null>>>({});
  const journey = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLElement>(null);
  const wall = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const picks = useRef<HTMLDivElement>(null);
  const camera = useRef<Camera | null>(null);

  const stage = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const place = useRef<HTMLDivElement>(null);
  const set = useRef<HTMLDivElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const leaf = useRef<HTMLElement>(null);
  const mark = useRef<SVGSVGElement>(null);
  // On narrow screens the page is laid out in full, so a small phone stands beside the piece instead.
  const hand = useRef<HTMLDivElement>(null);
  const handShell = useRef<HTMLDivElement>(null);
  const handLeaf = useRef<HTMLDivElement>(null);
  const handMark = useRef<SVGSVGElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLElement>(null);
  const seat = useRef<HTMLImageElement>(null);
  const stand = useRef<HTMLImageElement>(null);
  const near = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const newest = useRef<HTMLLIElement>(null);
  const running = useRef<Animation[]>([]);
  const turn = useRef(0);
  /** For people who prefer no movement: the close view of the tag simply shows. */
  const [close, setClose] = useState(false);

  const piece: Piece = PIECES[now];
  /** The same piece as its page shows it here: in this room, not in its own. */
  const shown: Piece = { ...piece, room: "emerald", wall: "room", image: GREEN[now].whole, shot: GREEN[now].shot ?? piece.shot, thumb: GREEN[now].thumb ?? piece.thumb };

  /** Stops whatever is moving and shuts the phone, ready for the next piece. */
  const shut = useCallback(() => {
    turn.current++;
    running.current.forEach((a) => a.cancel());
    running.current = [];
    camera.current?.hold(false);
    stage.current?.removeAttribute("data-moving");
    if (!isCalm()) stage.current?.setAttribute("data-shut", "");
  }, []);

  /** Ends it early, with the page open: the visitor has scrolled away. */
  const settle = useCallback(() => {
    shut();
    stage.current?.removeAttribute("data-shut");
  }, [shut]);

  /** Where the piece, its page and the words are stacked, the picture may have been scrolled past. This brings it back. */
  function face() {
    const top = frame.current?.getBoundingClientRect().top ?? 0;
    if (isStacked() && top < -40) scrollTo({ top: scrollY + top, behavior: isCalm() ? "instant" : "smooth" });
  }

  /** Plays the card coming to the phone, or the phone going to the tag, and then the page opens. */
  const play = useCallback(async (key: PieceKey, way: Way, asked: boolean) => {
    shut();
    const mine = turn.current;
    const { tag }: Piece = PIECES[key];
    setClose(isCalm() && way === "tag" && asked);
    if (isCalm()) return;
    const small = isStacked();
    const [home, body, glyph, page] = small ? [hand, handShell, handMark, handLeaf].map((ref) => ref.current) : [phone, shell, mark, leaf].map((ref) => ref.current);
    const cast = { stage: stage.current, frame: frame.current, set: set.current, world: world.current, home, body, mark: glyph, card: card.current, shade: shade.current, seat: seat.current, empty: stand.current, close: near.current, ring: ring.current, page, sheet: leaf.current };
    if (Object.values(cast).some((el) => !el)) return;

    // The page stays shut until its pictures are here. On a very slow line it just opens.
    const wanted = way === "card" ? [seat.current, stand.current, card.current?.querySelector("img")] : [near.current?.querySelector("img")];
    let ready = false;
    await Promise.race([
      Promise.all(wanted.map((image) => image?.decode())).then(() => { ready = true; }, () => {}),
      new Promise((done) => setTimeout(done, 1800)),
    ]);
    if (mine !== turn.current) return;
    stage.current?.removeAttribute("data-shut");
    if (!ready) return;
    camera.current?.hold(true);
    running.current = meet(way, cast as Cast, { small, spot: tag?.spot });
    await Promise.allSettled(running.current.map((a) => a.finished));
    if (mine === turn.current) camera.current?.hold(false);
  }, [shut]);
  useEffect(() => () => { turn.current++; }, []);

  // The camera follows the scroll from the first screen on.
  useEffect(() => {
    const [j, sc, wo, st, pl, wa, tx, pi] = [journey, scene, world, stage, place, wall, words, picks].map((ref) => ref.current as HTMLElement | null);
    const pieces = { ...cuts.current };
    if (!j || !sc || !wo || !st || !pl || !wa || !tx || !pi || ORDER.some((key) => !pieces[key])) return;
    const calm = isCalm();
    if (!calm) st.setAttribute("data-shut", "");
    const made = createCamera({ journey: j, scene: sc, world: wo, front: st, place: pl, wall: wa, words: tx, names: pi, pieces: pieces as Record<PieceKey, HTMLElement> }, {
      start: OPENS_ON,
      calm,
      onArrive: () => play(OPENS_ON, PIECES[OPENS_ON].first, false),
      onLeave: settle,
    });
    camera.current = made;
    return () => {
      made.destroy();
      camera.current = null;
    };
  }, [play, settle]);

  /** Walks to a piece, from the first screen or from another piece, and opens its page. */
  async function visit(key: PieceKey, opening: boolean) {
    if (key === now && !opening) return;
    shut();
    const mine = turn.current;
    setNow(key);
    setSeen((before) => (before.includes(key) ? before : [...before, key]));
    setBought(null);
    setClose(false);
    stage.current?.toggleAttribute("data-moving", !opening);
    if (!opening) face();
    await camera.current?.go(key);
    if (mine !== turn.current) return;
    stage.current?.removeAttribute("data-moving");
    if (opening) tabs.current[key]?.focus({ preventScroll: true });
    play(key, PIECES[key].first, false);
  }

  function onKeyDown(e: KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = beside(step);
    visit(next, false);
    tabs.current[next]?.focus();
  }

  const beside = (step: number) => ORDER[(ORDER.indexOf(now) + step + ORDER.length) % ORDER.length];

  /** On a phone, a swipe across the picture goes to the next piece. */
  const finger = useRef<[number, number] | null>(null);
  function onTouchStart(e: TouchEvent) {
    const { clientX: x, clientY: y } = e.touches[0];
    // The very edge of the screen belongs to the browser's own back gesture.
    finger.current = e.touches.length === 1 && x > 24 && x < innerWidth - 24 ? [x, y] : null;
  }
  function onTouchEnd(e: TouchEvent) {
    if (!finger.current) return;
    const { clientX, clientY } = e.changedTouches[0];
    const [dx, dy] = [clientX - finger.current[0], clientY - finger.current[1]];
    finger.current = null;
    if (Math.abs(dx) > 44 && Math.abs(dx) > 1.6 * Math.abs(dy)) visit(beside(dx < 0 ? 1 : -1), false);
  }

  /** The visitor asks to see the tag or the card again. */
  function again(way: Way) {
    face();
    play(now, way, true);
  }

  /** The pieces themselves can be pressed too. Their names are the buttons. */
  const pointed = (e: PointerEvent | React.MouseEvent) =>
    (e.target as HTMLElement).closest("a, button") ? null : camera.current?.under(e.clientX, e.clientY) ?? null;
  function onPoint(e: PointerEvent) {
    if (e.pointerType === "touch") return;
    const key = pointed(e);
    if (scene.current) scene.current.style.cursor = key ? "pointer" : "";
    for (const name of ORDER) names.current[name]?.toggleAttribute("data-hot", name === key);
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

  const lastOwner = piece.history[piece.history.length - 1][0];
  const explain = bought
    ? `The owner confirms it, you accept, and you are added after ${lastOwner === "Private owner" ? "the last owner" : lastOwner}. Everything before you stays on the page.`
    : null;
  const passOn = (
    <button className={s.button} type="button" onClick={pass}>
      {bought ? "Go back" : "See it change hands"}
    </button>
  );
  const still = getImageProps({ src: GREEN[OPENS_ON].whole, alt: PIECES[OPENS_ON].alt, sizes: "60vw" }).props;

  return (
    <>
      <div className={s.journey} ref={journey}>
        <section className={s.scene} ref={scene} aria-label="Choose a piece" onPointerMove={onPoint} onClick={(e) => { const key = pointed(e); if (key) visit(key, true); }}>
          <div className={s.wall} ref={wall}>
            <Image src={room} alt="" quality={90} preload sizes="100vw" />
          </div>
          <div className={s.intro} ref={words}>{children}</div>
          <div className={s.world} ref={world} role="img" aria-label="A painting, a book, a gown, a ring in its box and a bag, standing in a green room.">
            {ORDER.map((key) => (
              <Image
                key={key}
                ref={(el) => { cuts.current[key] = el; }}
                className={s.cut}
                data-piece={key}
                style={foot(key)}
                src={GREEN[key].cut}
                alt=""
                quality={90}
                loading="eager"
                fetchPriority={key === OPENS_ON ? "high" : "auto"}
                sizes={seen.includes(key) ? "(max-aspect-ratio: 5/4) 90vw, (max-width: 1099px) 90vw, 58vw" : "(max-aspect-ratio: 5/4) 45vw, (max-width: 1099px) 45vw, 30vw"}
              />
            ))}
          </div>
          <div className={s.picks} ref={picks}>
            {ORDER.map((key) => (
              <button key={key} type="button" data-piece={key} ref={(el) => { names.current[key] = el; }} onClick={() => visit(key, true)}>
                <span>{PIECES[key].label}</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className={s.stage} id="pieces" ref={stage} aria-label="The piece and its page">
        <div className={s.picture} ref={frame} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          {/* Left clear: the camera brings the piece here. */}
          <div className={s.place} ref={place}>
            <noscript>
              {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- alt comes with the spread props */}
              <img {...still} />
              <style>{`.${s.journey}{height:auto}.${s.scene}{position:relative;height:100svh}.${s.stage}{margin-top:0;background:#2b4537}.${s.place} img{display:block;width:100%;height:auto}`}</style>
            </noscript>
          </div>
          <div className={s.set} ref={set}>
            <Image key={now} ref={seat} className={s.seat} src={GREEN[now].seat} alt="" quality={90} sizes="(max-width: 1099px) 84vw, 40vw" />
            <Image ref={stand} className={s.bare} src={bareStand} alt="" quality={90} sizes="(max-width: 1099px) 84vw, 40vw" />
          </div>
          <div className={s.near} ref={near} data-on={close || undefined}>
            {piece.tag && <Image key={now} src={piece.tag.image} alt={close ? piece.tag.alt : ""} quality={75} sizes="(max-width: 1099px) 120vw, 110vw" />}
            <span ref={ring} />
          </div>
          <div className={s.hand} ref={hand} aria-hidden>
            <div className={s.shell} ref={handShell}>
              <div className={s.glass}>
                <Shut ref={handMark} />
                <div className={s.peek} ref={handLeaf}>
                  <Tick />
                  <strong>Authentic</strong>
                  <Cropped className={s.shot} image={shown.image} crop={shown.thumb} sizes="400px" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className={s.tabs} role="group" aria-label="Choose another piece" onKeyDown={onKeyDown}>
          {ORDER.map((key) => (
            <button key={key} type="button" aria-pressed={key === now} ref={(el) => { tabs.current[key] = el; }} onClick={() => visit(key, false)}>
              {PIECES[key].label}
            </button>
          ))}
        </div>

        <div className={s.lower}>
          <div className={s.tell}>
            <h2 aria-live="polite">{bought ? "Now it is yours" : piece.headline}</h2>
            <div className={s.why}>
              <p aria-live="polite">{explain ?? piece.why}</p>
              <p className={s.also}>{piece.also}</p>
              {passOn}
            </div>
            <div className={s.way}>
              <p>{piece.tag ? "Two ways to open its page" : "Too small for a tag, so it has a card"}</p>
              {piece.tag && (
                <button type="button" onClick={() => again("tag")}>
                  <Cropped className={s.close} image={piece.tag.image} crop={piece.tag.thumb} quality={75} sizes="480px" />
                  <span>{piece.tag.label}</span>
                </button>
              )}
              <button type="button" onClick={() => again("card")}>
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
                <PiecePage piece={shown} bought={bought} ref={leaf} newest={newest}>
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
