import { meta } from "@/components/landing/meta";
import { NameChoice } from "@/components/landing/name-choice";
import { Opening } from "@/components/landing/opening";
import { PIECES } from "@/components/landing/pieces";
import { PRIVATE_NAMES } from "@/components/landing/private-names";
import { Questions } from "@/components/landing/questions";
import { Site } from "@/components/landing/site";
import gown from "@/components/landing/media/gown.jpg";
import s from "@/components/landing/landing.module.css";

export const metadata = meta("/owners", "For owners | Tagit", PRIVATE_NAMES ? "Show that your piece is real, choose whether your name shows, and pass it on with its story." : "Show that your piece is real, keep its story and pass it on.");

export default function OwnersPage() {
  return (
    <Site room="saffron" here="/owners">
      <Opening title="Show that it is real, keep its story and pass it on" wall="gown" image={gown} alt={PIECES.gown.alt}>
        <p>When you own a piece, its page says who made it and where it has been. Your place in that story is yours to keep.</p>
      </Opening>

      <NameChoice>
        <ul className={s.list}>
          <li>
            <h3>Add yourself</h3>
            <p>Open the page of your piece and add yourself as its owner. We email you a code to make sure it is you, and the maker is asked to confirm it.</p>
          </li>
          <li>
            <h3>Show anyone</h3>
            <p>Who made it, and when, is there for anyone you want to show. They only need their phone.</p>
          </li>
        </ul>
      </NameChoice>

      <section className={s.band} data-room="burgundy">
        <div>
          <h2 className={s.big}>Passing it on</h2>
          <p className={s.lead}>Sell it or give it away, and the story goes with it.</p>
        </div>
        <ol className={s.list}>
          <li>
            <b>1</b>
            <h3>Say who it is going to</h3>
            <p>Open its page and give their name and email. We send you a code first, to make sure it is you.</p>
          </li>
          <li>
            <b>2</b>
            <h3>Hand it over</h3>
            <p>We send them a link. They accept it once they have the piece.</p>
          </li>
          <li>
            <b>3</b>
            <h3>Their name goes on next</h3>
            <p>Everything before them stays on the page, and we email them a certificate.</p>
          </li>
        </ol>
      </section>

      <Questions ask={["bought", "name", "cost", "lost"]} />
    </Site>
  );
}
