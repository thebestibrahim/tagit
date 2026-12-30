import { Phone } from "@/components/landing/piece-page";
import { PIECES, type Piece, type PieceKey } from "@/components/landing/pieces";
import l from "@/components/landing/landing.module.css";

export type Industry = "" | "fashion" | "arts" | "collectibles";

const LIKE: Record<Industry, PieceKey> = { "": "bag", fashion: "gown", arts: "painting", collectibles: "ring" };

/**
 * The page a maker is applying for. It fills in with the application: the name
 * goes on it as they type, and the picture follows what they make.
 */
export function FirstPage({ house, industry }: { house: string; industry: Industry }) {
  const like: Piece = PIECES[LIKE[industry]];
  const maker = house.trim() || "you";
  return (
    <div className={l.page} style={{ background: "none", height: "100%" }} role="img" aria-label={`An example of the page a piece made by ${maker} could have.`}>
      <Phone
        piece={{
          ...like,
          maker,
          name: "Your first piece",
          what: "What it is made of, and when",
          story: "Its story goes here, in your own words.",
          history: [
            ["Made by hand", "Today"],
            ["Its first owner", "When it is sold"],
          ],
        }}
      />
    </div>
  );
}
