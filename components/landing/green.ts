import type { StaticImageData } from "next/image";
import cutBag from "./media/cut-bag.webp";
import cutBook from "./media/cut-book.webp";
import cutGown from "./media/cut-gown.webp";
import cutPainting from "./media/cut-painting.webp";
import cutRing from "./media/cut-ring.webp";
import greenBag from "./media/green-bag.jpg";
import greenBook from "./media/green-book.jpg";
import greenGown from "./media/green-gown.jpg";
import greenPainting from "./media/green-painting.jpg";
import greenRing from "./media/green-ring.jpg";
import seatBag from "./media/seat-bag.webp";
import seatBook from "./media/seat-book.webp";
import seatGown from "./media/seat-gown.webp";
import seatPainting from "./media/seat-painting.webp";
import seatRing from "./media/seat-ring.webp";
import type { Crop, PieceKey } from "./pieces";

/** The same five pieces in the one green room of the home page: lifted off it with their shadows, whole, and their cards on the stand. */
export const GREEN: Record<PieceKey, { cut: StaticImageData; whole: StaticImageData; seat: StaticImageData; shot?: Crop; thumb?: Crop }> = {
  painting: { cut: cutPainting, whole: greenPainting, seat: seatPainting },
  book: { cut: cutBook, whole: greenBook, seat: seatBook },
  gown: { cut: cutGown, whole: greenGown, seat: seatGown },
  ring: { cut: cutRing, whole: greenRing, seat: seatRing, shot: { width: "300%", x: "8%", y: "27%" }, thumb: { width: "340%", x: "10%", y: "28%" } },
  bag: { cut: cutBag, whole: greenBag, seat: seatBag },
};
