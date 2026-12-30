import type { StaticImageData } from "next/image";
import painting from "./media/painting.jpg";
import bag from "./media/bag.jpg";
import ring from "./media/ring.jpg";
import gown from "./media/gown.jpg";
import book from "./media/book.jpg";
import cardPainting from "./media/card-painting.webp";
import cardBag from "./media/card-bag.webp";
import cardRing from "./media/card-ring.webp";
import cardGown from "./media/card-gown.webp";
import cardBook from "./media/card-book.webp";
import standPainting from "./media/stand-painting.webp";
import standBag from "./media/stand-bag.webp";
import standRing from "./media/stand-ring.webp";
import standGown from "./media/stand-gown.webp";
import standBook from "./media/stand-book.webp";
import tagPainting from "./media/close-painting.jpg";
import tagBag from "./media/close-bag.jpg";
import tagGown from "./media/close-gown.jpg";
import tagBook from "./media/close-book.jpg";

import type { Way } from "./meeting";
import type { Room } from "./rooms";
import type { Walled } from "./walls";

/** Part of a picture: how wide it is drawn against its frame, and which part shows. */
export type Crop = { width: string; x: string; y: string };

export type Piece = {
  label: string;
  name: string;
  what: string;
  maker: string;
  /** The room its picture was made in, and the picture itself, for the colours along its edges. */
  room: Room;
  wall: Walled;
  image: StaticImageData;
  alt: string;
  /** The piece as its own page shows it, and as the small picture on its tab. */
  shot: Crop;
  thumb: Crop;
  headline: string;
  why: string;
  /** Its card on its own, and the stand once the card has been lifted off it. */
  card: StaticImageData;
  stand: StaticImageData;
  /** Its tag, seen up close, and where it falls in that picture. Small things only have a card. */
  tag?: { image: StaticImageData; alt: string; label: string; spot: [number, number]; thumb: Crop };
  /** Which of the two is shown first. */
  first: Way;
  /** What the page says, in the maker's words. */
  story: string;
  history: [string, string][];
};

/** The makers, owners and pieces are examples. The footer says so. */
export const PIECES = {
  painting: {
    label: "Painting",
    name: "Harmattan",
    what: "Oil on linen, 2024",
    maker: "Ifeoma Bassey",
    room: "blue",
    wall: "painting",
    image: painting,
    alt: "A framed painting of a pale sun over red earth. Its engraved gold card stands in front of it.",
    shot: { width: "250%", x: "3%", y: "5%" },
    thumb: { width: "340%", x: "13%", y: "30%" },
    headline: "Painted in nine days in Kano",
    why: "The artist put it on record, so there is no doubt whose it is. You can see where it has hung and who has lived with it.",
    card: cardPainting,
    stand: standPainting,
    tag: { image: tagPainting, alt: "A small gold tag on the back of the canvas, beside the gallery’s label.", label: "The tag on the back", spot: [0.43, 0.4825], thumb: { width: "500%", x: "41%", y: "47%" } },
    first: "card",
    story: "I painted the sun as it looks through the dust in January, nine mornings in a row.",
    history: [
      ["Painted in Kano", "January 2024"],
      ["Shown at Galerie Ikoyi", "May 2024"],
      ["Private owner", "October 2025"],
    ],
  },
  bag: {
    label: "Bag",
    name: "The Satchel",
    what: "Tan calfskin, 2025",
    maker: "Calder & Eze",
    room: "burgundy",
    wall: "bag",
    image: bag,
    alt: "A tan leather handbag with a gold clasp. Its engraved gold card stands in front of it.",
    shot: { width: "252%", x: "3%", y: "6%" },
    thumb: { width: "340%", x: "10%", y: "45%" },
    headline: "Cut and stitched by one person",
    why: "The page names the person who made it, says where the leather came from and tells you how to look after it.",
    card: cardBag,
    stand: standBag,
    tag: { image: tagBag, alt: "A small gold tag stitched into the leather, above the name Calder & Eze.", label: "The tag sewn inside", spot: [0.359, 0.495], thumb: { width: "500%", x: "32%", y: "49%" } },
    first: "tag",
    story: "Amara Obi cut and stitched this bag alone, over three days. The leather is from Kano.",
    history: [
      ["Made in Lagos", "June 2025"],
      ["Tomi Balogun", "August 2025"],
    ],
  },
  ring: {
    label: "Ring",
    name: "Emerald ring",
    what: "Yellow gold, 2024",
    maker: "Maison Lagos",
    room: "emerald",
    wall: "ring",
    image: ring,
    alt: "An emerald ring in an open green box. Its engraved gold card stands in front of it.",
    shot: { width: "300%", x: "17%", y: "27%" },
    thumb: { width: "340%", x: "18%", y: "28%" },
    headline: "The emerald is older than the ring",
    why: "Adaeze Okonkwo’s mother wore it first. A detail like that is easily lost when a piece changes hands. Here it stays with the ring.",
    card: cardRing,
    stand: standRing,
    first: "card",
    story: "The stone comes from a ring Adaeze’s mother wore for thirty years. We set it again in yellow gold.",
    history: [
      ["Made in Lagos", "February 2024"],
      ["Adaeze Okonkwo", "March 2024"],
      ["Private owner", "June 2026"],
    ],
  },
  gown: {
    label: "Gown",
    name: "Evening gown",
    what: "Plum silk, 2023",
    maker: "Studio Halima",
    room: "saffron",
    wall: "gown",
    image: gown,
    alt: "A plum silk evening gown on a stand. Its engraved silver card stands in front of it.",
    shot: { width: "250%", x: "3%", y: "2%" },
    thumb: { width: "300%", x: "7%", y: "6%" },
    headline: "Made for one night in Abuja",
    why: "It has a second owner now. The page still tells them who made it, who it was made for and where it was first worn.",
    card: cardGown,
    stand: standGown,
    tag: { image: tagGown, alt: "A small tag sewn into the lining, beneath the maker’s label.", label: "The tag in the lining", spot: [0.4245, 0.549], thumb: { width: "500%", x: "41%", y: "58%" } },
    first: "tag",
    story: "Cut for Sade Cole to wear to a wedding in Abuja. Eleven metres of silk, pleated by hand.",
    history: [
      ["Made in Abuja", "October 2023"],
      ["Sade Cole", "November 2023"],
      ["Zainab Musa", "January 2026"],
    ],
  },
  book: {
    label: "Book",
    name: "The River Road",
    what: "First printing, 1962",
    maker: "Obi & Daughters",
    room: "rust",
    wall: "book",
    image: book,
    alt: "A hardback book called The River Road. Its engraved black metal card stands in front of it.",
    shot: { width: "262%", x: "6%", y: "10%" },
    thumb: { width: "340%", x: "16%", y: "25%" },
    headline: "One family kept it for 63 years",
    why: "An old book is worth more when you can show where it has been. The family, the year they bought it and the sale are all here.",
    card: cardBook,
    stand: standBook,
    tag: { image: tagBook, alt: "A small gold tag inside the front cover.", label: "The tag in the cover", spot: [0.473, 0.587], thumb: { width: "500%", x: "47%", y: "64%" } },
    first: "tag",
    story: "Bought new in Ibadan in 1962, and kept on the same shelf until the house was sold.",
    history: [
      ["Printed in Ibadan", "1962"],
      ["Private owner", "1962"],
      ["Chidinma Eze", "June 2025"],
    ],
  },
} satisfies Record<string, Piece>;

export type PieceKey = keyof typeof PIECES;
/** As they stand on the shelf, left to right. */
export const ORDER: PieceKey[] = ["painting", "book", "gown", "ring", "bag"];
