/**
 * How a piece opens its page. Its card is loose, so the card comes to the phone
 * and is laid on it. Its tag is part of the piece, so the phone goes to the tag.
 */
export type Way = "tag" | "card";
type Point = [number, number];
type Box = { x: number; y: number; w: number; h: number };

/** The card's corners in every picture, as parts of its width and height: top left, top right, bottom right, bottom left. */
const SEAT: Point[] = [[0.34202, 0.67096], [0.57881, 0.6943], [0.57136, 0.97747], [0.33315, 0.94209]];
const SHAPE = 16 / 9;
/** A bank card's height against its width, and its width against a phone's. */
const CARD = 0.6308;
const ACROSS = 1.08;
/** Which part of the close view shows when its space is another shape, on wide and narrow screens. The stylesheet says the same. */
const LOOK: Record<"wide" | "narrow", Point> = { wide: [0.42, 0.5], narrow: [0.56, 0.5] };
const EASE = "cubic-bezier(.55,0,.15,1)";

/** Lays a w by h box over any four corners. */
function lay(w: number, h: number, [a, b, c, d]: Point[]) {
  const sx = a[0] - b[0] + c[0] - d[0];
  const sy = a[1] - b[1] + c[1] - d[1];
  const [x1, y1, x2, y2] = [b[0] - c[0], b[1] - c[1], d[0] - c[0], d[1] - c[1]];
  const det = x1 * y2 - x2 * y1;
  const g = (sx * y2 - x2 * sy) / det;
  const k = (x1 * sy - sx * y1) / det;
  const m = [
    (b[0] - a[0] + g * b[0]) / w, (b[1] - a[1] + g * b[1]) / w, 0, g / w,
    (d[0] - a[0] + k * d[0]) / h, (d[1] - a[1] + k * d[1]) / h, 0, k / h,
    0, 0, 1, 0,
    a[0], a[1], 0, 1,
  ];
  return `matrix3d(${m.map((v) => +v.toFixed(7)).join()})`;
}

const smooth = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** The card on its way: lifted a little towards the viewer, then set down. */
function flight(from: Point[], to: Point[], start: number, end: number, size: [number, number], rise: number): Keyframe[] {
  const steps = 24;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = smooth(i / steps);
    const up = Math.sin(Math.PI * t);
    const at = from.map(([x, y], n): Point => [x + (to[n][0] - x) * t, y + (to[n][1] - y) * t]);
    const [cx, cy] = [0, 1].map((n) => at.reduce((sum, p) => sum + p[n], 0) / 4);
    const near = 1 + 0.09 * up;
    const corners = at.map(([x, y]): Point => [cx + (x - cx) * near, cy + (y - cy) * near - rise * up]);
    return { transform: lay(...size, corners), opacity: 1, offset: start + ((end - start) * i) / steps };
  });
}

export type Cast = {
  stage: HTMLElement;
  frame: HTMLElement;
  /** The picture the card was drawn in, so its corners are known. */
  set: HTMLElement;
  /** The room, which comes closer when the phone goes to the tag. */
  world: HTMLElement;
  /** Where the phone stands, the phone itself, its mark and its screen. */
  home: HTMLElement;
  body: HTMLElement;
  mark: Element;
  page: HTMLElement;
  /** The page in full. On narrow screens it lies under the picture, outside the phone. */
  sheet: HTMLElement;
  /** The loose card, its shadow, the card on its stand, and the stand without it. */
  card: HTMLElement;
  shade: HTMLElement;
  seat: HTMLElement;
  empty: HTMLElement;
  /** The close view of the tag, and the ring that shows it has been read. */
  close: HTMLElement;
  ring: HTMLElement;
};

export function meet(way: Way, cast: Cast, options: { small: boolean; spot?: Point }): Animation[] {
  const { stage, frame, set, world, home, body, mark, page, sheet, card, shade, seat: seated, empty, close, ring } = cast;
  const { small, spot } = options;
  const origin = stage.getBoundingClientRect();
  const box = (el: HTMLElement): Box => {
    const r = el.getBoundingClientRect();
    return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
  };
  const view = box(frame);
  const phone = box(home);
  const total = way === "card" ? 3100 : 4100;
  const at = (ms: number) => ms / total;
  const running: Animation[] = [];
  const play = (el: Element, frames: Keyframe[]) => running.push(el.animate(frames, { duration: total, fill: "backwards" }));

  const read = (ms: number, from: string) => {
    play(page, [
      { clipPath: `circle(0 at ${from})` },
      { clipPath: `circle(0 at ${from})`, offset: at(ms), easing: EASE },
      { clipPath: `circle(150% at ${from})`, offset: at(ms + 700) },
      { clipPath: `circle(150% at ${from})` },
    ]);
    if (sheet !== page) play(sheet, [{ opacity: 0.2 }, { opacity: 0.2, offset: at(ms + 100) }, { opacity: 1, offset: at(ms + 700) }, { opacity: 1 }]);
  };

  if (way === "card") {
    const drawn = box(set);
    const seat = SEAT.map(([u, v]): Point => [drawn.x + u * drawn.w, drawn.y + v * drawn.h]);
    // Phones read at the top, so that is where the card is laid.
    const [w, h] = [phone.w * ACROSS, phone.w * ACROSS * CARD];
    const turn = (-4 * Math.PI) / 180;
    const rest = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Point[]).map(([sx, sy]): Point => {
      const [x, y] = [(sx * w) / 2, (sy * h) / 2];
      return [phone.x + phone.w / 2 + x * Math.cos(turn) - y * Math.sin(turn), phone.y + phone.h * 0.25 + x * Math.sin(turn) + y * Math.cos(turn)];
    });
    const size: [number, number] = [card.offsetWidth, card.offsetHeight];
    const rise = drawn.h * 0.12;
    const sitting = lay(...size, seat);
    play(card, [
      { transform: sitting, opacity: 0, offset: 0 },
      { transform: sitting, opacity: 0, offset: at(180) },
      { transform: sitting, opacity: 1, offset: at(280) },
      ...flight(seat, rest, at(380), at(1400), size, rise),
      ...flight(rest, seat, at(1950), at(2900), size, rise),
      { transform: sitting, opacity: 1, offset: at(3000) },
      { transform: sitting, opacity: 0, offset: 1 },
    ]);
    play(empty, [
      { opacity: 0 },
      { opacity: 0, offset: at(280) },
      { opacity: 1, offset: at(380) },
      { opacity: 1, offset: at(2900) },
      { opacity: 0, offset: at(3000) },
      { opacity: 0 },
    ]);
    // The card on its stand goes as the loose one lifts off it, and is back before that one leaves.
    play(seated, [
      { opacity: 1 },
      { opacity: 1, offset: at(280) },
      { opacity: 0, offset: at(380) },
      { opacity: 0, offset: at(2900) },
      { opacity: 1, offset: at(3000) },
      { opacity: 1 },
    ]);
    play(shade, [
      { opacity: 0 },
      { opacity: 0, offset: at(380) },
      { opacity: 1, offset: at(900) },
      { opacity: 0.75, offset: at(1400) },
      { opacity: 0.75, offset: at(1950) },
      { opacity: 1, offset: at(2300) },
      { opacity: 0, offset: at(2880) },
      { opacity: 0 },
    ]);
    play(body, [
      { transform: "none" },
      { transform: "none", offset: at(1380), easing: "ease-out" },
      { transform: "translateY(0.7%)", offset: at(1450), easing: "ease-in-out" },
      { transform: "none", offset: at(1700) },
      { transform: "none" },
    ]);
    read(1430, "50% 25%");
    return running;
  }

  // The same crop as the stylesheet gives the close view.
  const [u, v] = spot ?? [0.4, 0.5];
  const tall = view.w / view.h < SHAPE;
  const [w, h] = tall ? [view.h * SHAPE, view.h] : [view.w, view.w / SHAPE];
  const look = LOOK[small ? "narrow" : "wide"];
  const tag: Point = [(view.w - w) * look[0] + u * w, (view.h - h) * look[1] + v * h];
  const reach = w * 0.062;
  ring.style.cssText = `left:${tag[0]}px;top:${tag[1]}px;width:${reach * 2}px`;

  const scale = small ? 1.2 : 0.8;
  const lean = (-8 * Math.PI) / 180;
  const [pw, ph] = [phone.w * scale, phone.h * scale];
  // The phone's top corner stops just short of the tag.
  const corner: Point = [view.x + tag[0] + reach * 1.02, view.y + tag[1] - ph * 0.1];
  const middle: Point = [corner[0] + (pw / 2) * Math.cos(lean) - (ph / 2) * Math.sin(lean), corner[1] + (pw / 2) * Math.sin(lean) + (ph / 2) * Math.cos(lean)];
  const there = `translate(${middle[0] - phone.x - phone.w / 2}px, ${middle[1] - phone.y - phone.h / 2}px) rotate(-8deg) scale(${scale})`;
  play(body, [
    { transform: "translate(0px, 0px) rotate(0deg) scale(1)" },
    { transform: "translate(0px, 0px) rotate(0deg) scale(1)", offset: at(420), easing: EASE },
    { transform: there, offset: at(1700) },
    { transform: there, offset: at(3050), easing: EASE },
    { transform: "translate(0px, 0px) rotate(0deg) scale(1)", offset: at(4000) },
    { transform: "none" },
  ]);
  play(world, [
    { transform: "none", easing: EASE },
    { transform: "scale(1.5)", offset: at(900) },
    { transform: "scale(1.5)", offset: at(3150), easing: EASE },
    { transform: "none", offset: 1 },
  ]);
  play(close, [
    { opacity: 0 },
    { opacity: 0, offset: at(220), easing: "ease-in-out" },
    { opacity: 1, offset: at(820) },
    { opacity: 1, offset: at(3200), easing: "ease-in-out" },
    { opacity: 0, offset: at(3850) },
    { opacity: 0 },
  ]);
  play(ring, [
    { opacity: 0, transform: "translate(-50%, -50%) scale(.9)" },
    { opacity: 0, transform: "translate(-50%, -50%) scale(.9)", offset: at(1660), easing: "ease-out" },
    { opacity: 1, transform: "translate(-50%, -50%) scale(1)", offset: at(1760), easing: "ease-out" },
    { opacity: 0, transform: "translate(-50%, -50%) scale(1.9)", offset: at(2560) },
    { opacity: 0, transform: "translate(-50%, -50%) scale(1.9)" },
  ]);
  play(mark, [
    { transform: "scale(1)" },
    { transform: "scale(1)", offset: at(1660) },
    { transform: "scale(1.25)", offset: at(1800) },
    { transform: "scale(1)", offset: at(2000) },
    { transform: "scale(1)" },
  ]);
  read(1800, "0% 12%");
  return running;
}
