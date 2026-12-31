import { CUTS } from "./cuts";
import type { PieceKey } from "./pieces";

/**
 * One room, one camera. The pieces stand at different distances. Scrolling
 * walks the camera from the doorway up to the chosen piece, so what is near
 * goes by quickly and what is far hardly moves. Choosing another piece steps
 * back, crosses the room and goes in again.
 */

/** How far each piece stands from the doorway. The gown is about one step in. */
const DEPTH: Record<PieceKey, number> = { painting: 1.5, gown: 1.1, bag: 0.8, book: 0.72, ring: 0.62 };
/** How much of the space left for it each piece takes. The gown's train may run past it. */
const FILL: Record<PieceKey, number> = { painting: 0.94, gown: 1.12, bag: 0.92, book: 0.86, ring: 0.8 };
const WORDS = 1.9;
const WALL = 2.6;
/** The stylesheet lays every piece out at twice its size and halves it, so it stays sharp close up. */
const HALF = 0.5;

/** Where the camera is, how much each piece can be seen from there, and how far it has stepped aside (left below nothing, right above). */
type View = { z: number; x: number; y: number; on: Record<PieceKey, number>; aside: Record<PieceKey, number> };
const KEYS = Object.keys(DEPTH) as PieceKey[];
const each = (value: (key: PieceKey) => number) => Object.fromEntries(KEYS.map((key) => [key, value(key)])) as Record<PieceKey, number>;
const DOORWAY: View = { z: 0, x: 0, y: 0, on: each(() => 1), aside: each(() => 0) };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (a: View, b: View, t: number): View => ({ z: mix(a.z, b.z, t), x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), on: each((key) => mix(a.on[key], b.on[key], t)), aside: each((key) => mix(a.aside[key], b.aside[key], t)) });
const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Sets off as soon as the page is scrolled and slows down as it arrives. */
const stride = (v: number) => 1 - (1 - clamp(v)) ** 1.5;
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };

export type Set = {
  journey: HTMLElement;
  scene: HTMLElement;
  /** Holds the pieces. */
  world: HTMLElement;
  /** The part that scrolls up in front, and the space in it left clear for the piece. */
  front: HTMLElement;
  place: HTMLElement;
  wall: HTMLElement;
  words: HTMLElement;
  names: HTMLElement;
  pieces: Record<PieceKey, HTMLElement>;
};

export type Camera = {
  /** Goes to a piece. From the doorway it walks in; from another piece it crosses the room. */
  go: (key: PieceKey) => Promise<void>;
  /** The piece under a point on the screen, nearest first. */
  under: (x: number, y: number) => PieceKey | null;
  /** Keeps the view still while the phone or the card is moving. */
  hold: (still: boolean) => void;
  destroy: () => void;
};

export function createCamera(set: Set, options: { start: PieceKey; calm: boolean; onArrive: () => void; /** The visitor scrolls back up, away from the piece. */ onLeave: () => void }): Camera {
  const { journey, scene, world, front, place, wall, words, names, pieces } = set;
  const { calm, onArrive, onLeave } = options;
  let chosen = options.start;
  let travel = 1;
  let middle = [0, 0];
  const stands = {} as Record<PieceKey, { x: number; y: number; w: number; h: number }>;
  /** The view of the chosen piece, which moves when another is chosen. */
  let close: View = DOORWAY;
  let walk: { from: View; began: number; done: () => void } | null = null;
  let stroll: { from: number; began: number; done: () => void } | null = null;
  let at = -1;
  let aim = [0, 0];
  const lean = [0, 0];
  let held = false;
  let arrived = false;
  let near = false;
  let last = 0;
  let raf = 0;
  let gone = false;

  /** The view from which a piece fills the space left for it. */
  function facing(key: PieceKey): View {
    const { x, y, w, h } = stands[key];
    const [f, p] = [front.getBoundingClientRect(), place.getBoundingClientRect()];
    const spot = { x: p.left - f.left, y: p.top - f.top, w: p.width, h: p.height };
    const size = Math.max(1.02, Math.min(spot.w / w, spot.h / h) * FILL[key]);
    const d = DEPTH[key];
    const z = d * (1 - 1 / size);
    const to = [spot.x + spot.w / 2, spot.y + spot.h];
    return { z, x: (x - middle[0]) * d - (to[0] - middle[0]) * (d - z), y: (y - middle[1]) * d - (to[1] - middle[1]) * (d - z), on: each((k) => (k === key ? 1 : 0)), aside: each((k) => (k === key ? 0 : stands[k].x < x ? -1 : 1)) };
  }

  function measure() {
    travel = Math.max(1, journey.offsetHeight - scene.offsetHeight);
    middle = [scene.offsetWidth / 2, Math.min(innerHeight, scene.offsetHeight) * 0.5];
    for (const key of KEYS) {
      const el = pieces[key];
      stands[key] = { x: world.offsetLeft + el.offsetLeft, y: world.offsetTop + el.offsetTop, w: el.offsetWidth * HALF * CUTS[key].w, h: el.offsetHeight * HALF * CUTS[key].h };
    }
    if (!walk) close = facing(chosen);
    wake();
  }

  const scrolled = () => clamp(-journey.getBoundingClientRect().top / travel);

  function draw(p: number) {
    const view = between(DOORWAY, close, stride(p));
    const x = view.x + lean[0] * middle[0] * 0.05;
    const y = view.y + lean[1] * middle[1] * 0.025;
    const seen = (depth: number, from = [0, 0]) => {
      const gap = Math.max(0.02, depth - view.z);
      return { size: depth / gap, x: ((from[0] * depth - x) / gap) - from[0], y: ((from[1] * depth - y) / gap) - from[1], gap };
    };
    for (const key of KEYS) {
      const el = pieces[key];
      const s = seen(DEPTH[key], [stands[key].x - middle[0], stands[key].y - middle[1]]);
      // The others part to the sides, solid until they are out of the way.
      const step = Math.sign(view.aside[key]) * Math.abs(view.aside[key]) ** 1.2 * middle[0] * 1.9;
      const shown = smooth(view.on[key] / 0.16) * smooth((s.gap - 0.1) / 0.12);
      el.style.opacity = shown.toFixed(3);
      el.style.visibility = shown < 0.004 ? "hidden" : "";
      el.style.transform = `translate3d(${(s.x + step).toFixed(2)}px, ${s.y.toFixed(2)}px, 0) scale(${(HALF * s.size).toFixed(5)}) translate(${-CUTS[key].x * 100}%, ${-CUTS[key].y * 100}%)`;
    }
    const w = seen(WORDS);
    // The headline is gone before the edge of the screen could cut it.
    words.style.transform = `translate3d(${(w.x * 0.25).toFixed(2)}px, ${w.y.toFixed(2)}px, 0) scale(${w.size.toFixed(4)})`;
    words.style.opacity = (1 - smooth((p - 0.06) / 0.26)).toFixed(3);
    words.style.visibility = p > 0.34 ? "hidden" : "";
    names.style.opacity = (1 - smooth(p / 0.16)).toFixed(3);
    names.style.visibility = p > 0.2 ? "hidden" : "";
    const b = seen(WALL);
    wall.style.transform = `translate3d(${b.x.toFixed(2)}px, ${b.y.toFixed(2)}px, 0) scale(${b.size.toFixed(4)})`;
  }

  function frame(ms: number) {
    raf = 0;
    if (gone) return;
    const dt = Math.min(0.05, (ms - last) / 1000 || 0.016);
    last = ms;
    let busy = false;

    if (stroll) {
      const t = clamp((ms - stroll.began) / 1500);
      const top = journey.getBoundingClientRect().top + scrollY + travel;
      scrollTo({ top: Math.round(mix(stroll.from, top, t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)), behavior: "instant" });
      if (t === 1) { const { done } = stroll; stroll = null; done(); }
      busy = true;
    }
    if (walk) {
      const t = clamp((ms - walk.began) / 1250);
      const across = between(walk.from, facing(chosen), smooth(t));
      close = between(across, DOORWAY, 0.62 * Math.sin(Math.PI * t) ** 1.4);
      if (t === 1) { const { done } = walk; walk = null; close = facing(chosen); done(); }
      busy = true;
    }

    const want = calm ? Math.round(scrolled()) : scrolled();
    if (at < 0 || calm) at = want;
    at += (want - at) * (1 - Math.exp(-dt * 13));
    if (Math.abs(want - at) < 0.0004) at = want;
    else busy = true;

    for (const i of [0, 1]) {
      const to = held ? 0 : aim[i];
      lean[i] += (to - lean[i]) * (1 - Math.exp(-dt * 4));
      if (Math.abs(to - lean[i]) < 0.002) lean[i] = to;
      else busy = true;
    }
    draw(at);
    if (!arrived && at > 0.985 && !stroll) { arrived = true; onArrive(); }
    if (at > 0.985) near = true;
    else if (near && at < 0.9 && !stroll) { near = false; onLeave(); }
    if (busy) raf = requestAnimationFrame(frame);
  }
  function wake() {
    if (raf || gone) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === "touch" || calm) return;
    aim = [(e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1];
    if (journey.getBoundingClientRect().bottom > 0) wake();
  };
  /** The visitor's own scrolling always wins. */
  const stop = () => {
    if (!stroll) return;
    const { done } = stroll;
    stroll = null;
    done();
  };
  addEventListener("scroll", wake, { passive: true });
  addEventListener("pointermove", onMove, { passive: true });
  addEventListener("wheel", stop, { passive: true });
  addEventListener("touchstart", stop, { passive: true });
  const sizer = new ResizeObserver(measure);
  sizer.observe(scene);
  sizer.observe(world);
  sizer.observe(place);
  measure();

  return {
    async go(key) {
      const p = scrolled();
      const moves: Promise<void>[] = [];
      if (key !== chosen) {
        const from = close;
        chosen = key;
        walk?.done();
        walk = null;
        if (p < 0.02 || calm) close = facing(key);
        else moves.push(new Promise((done) => { walk = { from, began: performance.now(), done }; }));
      }
      if (p < 0.985) {
        arrived = true;
        const top = journey.getBoundingClientRect().top + scrollY;
        if (calm) scrollTo({ top: top + travel, behavior: "instant" });
        else moves.push(new Promise((done) => { stroll = { from: scrollY, began: performance.now(), done }; }));
      }
      wake();
      await Promise.all(moves);
    },
    under(x, y) {
      for (const key of [...KEYS].sort((a, b) => DEPTH[a] - DEPTH[b])) {
        const r = pieces[key].getBoundingClientRect();
        const { x: cx, y: cy, w, h } = CUTS[key];
        const [left, bottom] = [r.left + r.width * cx, r.top + r.height * cy];
        if (Math.abs(x - left) < (r.width * w) / 2 && y < bottom && y > bottom - r.height * h) return key;
      }
      return null;
    },
    hold(still) {
      held = still;
      wake();
    },
    destroy() {
      gone = true;
      cancelAnimationFrame(raf);
      sizer.disconnect();
      removeEventListener("scroll", wake);
      removeEventListener("pointermove", onMove);
      removeEventListener("wheel", stop);
      removeEventListener("touchstart", stop);
    },
  };
}
