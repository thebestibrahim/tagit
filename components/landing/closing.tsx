import Link from "next/link";
import s from "./landing.module.css";

/** The invitation to makers, at the end of every page. */
export function Closing() {
  return (
    <section className={s.closing} id="apply" aria-labelledby="apply-title">
      <h2 className={s.big} id="apply-title">If you make things worth keeping, put them on record</h2>
      <div>
        <p>We are taking on our first makers. Tell us what you make and how many in a year, and we will send you a price. We reply within 24 hours.</p>
        <Link className={s.button} href="/auth/register">Apply as a maker</Link>
        <p>
          Or write to <a href="mailto:business@tagitlux.com">business@tagitlux.com</a>
        </p>
      </div>
    </section>
  );
}
