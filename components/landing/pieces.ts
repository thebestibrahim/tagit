import type { StaticImageData } from "next/image";
import painting from "./media/painting.jpg";
import bag from "./media/bag.jpg";
import ring from "./media/ring.jpg";
import gown from "./media/gown.jpg";
import book from "./media/book.jpg";
import tagPainting from "./media/tag-painting.jpg";
import tagBag from "./media/tag-bag.jpg";
import tagGown from "./media/tag-gown.jpg";
import tagBook from "./media/tag-book.jpg";

/** Part of a picture: how wide it is drawn against its frame, and which part shows. */
export type Crop = { width: string; x: string; y: string };

export type Piece = {
  label: string;
  name: string;
  what: string;
  maker: string;
  /** The wall behind the piece, and the colour that reads on it. */
  house: string;
  on: string;
  image: StaticImageData;
  alt: string;
  /** The piece as its own page shows it, and as the small picture on its tab. */
  shot: Crop;
  thumb: Crop;
  headline: string;
  why: string;
  /** Where its tag is, or why it has a card instead. */
  way: string;
  close: { image: StaticImageData; crop: Crop; alt: string };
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
    house: "#3d5788",
    on: "#fff",
    image: painting,
    alt: "A framed painting of a pale sun over red earth. Its engraved gold card stands in front of it.",
    shot: { width: "250%", x: "9%", y: "21%" },
    thumb: { width: "340%", x: "13%", y: "30%" },
    headline: "Painted in nine days in Kano",
    why: "The artist put it on record, so there is no doubt whose it is. You can see where it has hung and who has lived with it.",
    way: "It has a tag on the back as well as this card. Either one opens its page.",
    close: { image: tagPainting, crop: { width: "500%", x: "70%", y: "48%" }, alt: "A small gold tag on the back of the canvas." },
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
    house: "#ded2c0",
    on: "#17201d",
    image: bag,
    alt: "A tan leather handbag with a gold clasp. Its engraved black metal card stands in front of it.",
    shot: { width: "235%", x: "5%", y: "44%" },
    thumb: { width: "340%", x: "10%", y: "45%" },
    headline: "Cut and stitched by one person",
    why: "The page names the person who made it, says where the leather came from and tells you how to look after it.",
    way: "It has a tag sewn inside as well as this card. Either one opens its page.",
    close: { image: tagBag, crop: { width: "400%", x: "50%", y: "36%" }, alt: "A small gold tag stitched to the leather." },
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
    house: "#2a4f43",
    on: "#fff",
    image: ring,
    alt: "An emerald ring in an open green box. Its engraved gold card stands in front of it.",
    shot: { width: "300%", x: "17%", y: "27%" },
    thumb: { width: "340%", x: "18%", y: "28%" },
    headline: "The emerald is older than the ring",
    why: "Adaeze Okonkwo's mother wore it first. A detail like that is easily lost when a piece changes hands. Here it stays with the ring.",
    way: "It is too small for a tag, so this card goes with it. Hold your phone to the card and its page opens.",
    close: { image: ring, crop: { width: "300%", x: "46%", y: "100%" }, alt: "The gold card that goes with the ring." },
    story: "The stone comes from a ring Adaeze's mother wore for thirty years. We set it again in yellow gold.",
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
    house: "#c1ccd2",
    on: "#17201d",
    image: gown,
    alt: "A plum silk evening gown on a stand. Its engraved silver card stands in front of it.",
    shot: { width: "215%", x: "3%", y: "16%" },
    thumb: { width: "340%", x: "8%", y: "20%" },
    headline: "Made for one night in Abuja",
    why: "It has a second owner now. The page still tells them who made it, who it was made for and where it was first worn.",
    way: "It has a tag sewn into the lining as well as this card. Either one opens its page.",
    close: { image: tagGown, crop: { width: "460%", x: "63%", y: "60%" }, alt: "A small tag sewn beneath the maker's label." },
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
    house: "#96513e",
    on: "#fff",
    image: book,
    alt: "A hardback book called The River Road. Its engraved black metal card stands in front of it.",
    shot: { width: "250%", x: "11%", y: "25%" },
    thumb: { width: "340%", x: "16%", y: "25%" },
    headline: "One family kept it for 63 years",
    why: "An old book is worth more when you can show where it has been. The family, the year they bought it and the sale are all here.",
    way: "It has a tag inside the cover as well as this card. Either one opens its page.",
    close: { image: tagBook, crop: { width: "460%", x: "56%", y: "80%" }, alt: "A small gold tag inside the front cover." },
    story: "Bought new in Ibadan in 1962, and kept on the same shelf until the house was sold.",
    history: [
      ["Printed in Ibadan", "1962"],
      ["Private owner", "1962"],
      ["Chidinma Eze", "June 2025"],
    ],
  },
} satisfies Record<string, Piece>;

export type PieceKey = keyof typeof PIECES;
export const ORDER: PieceKey[] = ["painting", "bag", "ring", "gown", "book"];
