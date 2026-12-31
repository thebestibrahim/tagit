/**
 * Every page is a room painted one colour. The colours themselves are in
 * landing.module.css, under [data-room].
 */
export type Room = "emerald" | "burgundy" | "saffron" | "blue" | "rust";

/** The pages of the site, in the order the menu lists them. */
export const PAGES = [
  { href: "/buyers", label: "For buyers" },
  { href: "/owners", label: "For owners" },
  { href: "/makers", label: "For makers" },
  { href: "/tags-and-cards", label: "Tags and cards" },
  { href: "/questions", label: "Questions" },
] as const;
