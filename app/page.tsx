import Link from "next/link";
import { meta } from "@/components/landing/meta";
import { Onward } from "@/components/landing/onward";
import { Showcase } from "@/components/landing/showcase";
import { Site } from "@/components/landing/site";
import s from "@/components/landing/landing.module.css";

export const metadata = meta(
  "/",
  "Tagit: know it is real, and know its story",
  "See that a piece is real, who made it and who has owned it. For art, jewellery, clothing, accessories and the things people collect.",
);

export default function LandingPage() {
  return (
    <Site room="emerald">
      <Showcase>
        <h1>Know that it is real, <br />who made it and who has owned it</h1>
        <div>
          <p>Anything worth keeping can have a page of its own. Choose one and watch it open.</p>
          <Link className={s.button} href="/auth/register">Apply as a maker</Link>
        </div>
      </Showcase>
      <Onward />
    </Site>
  );
}
