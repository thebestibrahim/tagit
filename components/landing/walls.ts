import type { CSSProperties } from "react";

/** The colours along the edges of each picture, read from the finished files, so that a room carries on past its picture without a seam. */
const EDGES = {
  "shelf": { w: ["#334e3f", "#3b5a48", "#3e6352", "#284236", "#20352c"], f: ["#2e4a3b", "#2d483a", "#274134", "#243b31", "#223730"], l: ["#324d3e", "#2e493a", "#2b4738", "#2e4a3c"], r: ["#1f342b", "#1d3229", "#1e332a", "#223730"] },
  "shelf-tall": { w: ["#3a5b48", "#395a49", "#375748", "#304f40", "#2b4639"], f: ["#304c3d", "#2c4639", "#294336", "#273f35", "#243e33"], l: ["#3a5b48", "#34513f", "#335242", "#304c3d"], r: ["#2b4639", "#263d33", "#1b2e28", "#243e33"] },
  "makers": { w: ["#334f81", "#436197", "#496aa0", "#4b6ea8", "#2c4a7e"], f: ["#2f4d7f", "#345286", "#314f83", "#2d4979", "#294374"], l: ["#334f81", "#2f4b7d", "#2d4b7f", "#304d7f"], r: ["#2b497d", "#294577", "#1b335f", "#294374"] },
  "painting": { w: ["#395992", "#3f629c", "#33538c", "#244173", "#1d3865"], f: ["#5675ac", "#4e6ba3", "#3e5688", "#375790", "#32528d"], l: ["#395992", "#3a5992", "#3d5d98", "#5675ac"], r: ["#1d3865", "#233d6e", "#233d6e", "#32528c"] },
  "bag": { w: ["#642b32", "#6c2f37", "#5c272f", "#491e25", "#3f1a21"], f: ["#823c46", "#76373f", "#682b30", "#602a33", "#5c2932"], l: ["#642b32", "#662c33", "#692c34", "#823b46"], r: ["#3f1a21", "#451d25", "#461e26", "#5b2831"] },
  "ring": { w: ["#3d5f4f", "#436857", "#385849", "#2a4439", "#233a30"], f: ["#577d6a", "#4e7361", "#435d48", "#3b5d4f", "#36584a"], l: ["#3e6050", "#3e5e4f", "#3f6453", "#577d6a"], r: ["#233a30", "#274136", "#294036", "#36584a"] },
  "gown": { w: ["#d29e62", "#d6a469", "#cd9759", "#be8445", "#b3783e"], f: ["#d9b07a", "#d6a76f", "#cc9b5d", "#cb995a", "#c89554"], l: ["#d29e62", "#d19d61", "#d4a165", "#d9b07a"], r: ["#b3783e", "#b67e41", "#b87f40", "#c89554"] },
  "book": { w: ["#ad4e3a", "#b55642", "#a34735", "#8b3828", "#7a3023"], f: ["#c16953", "#b75f4b", "#9e4533", "#a44b39", "#9e4736"], l: ["#ae4f3b", "#ae4f3d", "#b1523e", "#c16953"], r: ["#7a3023", "#823427", "#823427", "#9e4736"] },
} as const;

export type Walled = keyof typeof EDGES;

/** Hands a picture's edges to the stylesheet: --w along the top, --f along the floor, --l and --r down the sides. */
export function edges(name: Walled, prefix = ""): CSSProperties {
  const out: Record<string, string> = {};
  for (const [side, colours] of Object.entries<readonly string[]>(EDGES[name])) colours.forEach((colour, i) => { out[`--${prefix}${side}${i}`] = colour; });
  return out;
}
