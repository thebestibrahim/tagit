import type { Metadata } from "next";
import { Tenor_Sans } from "next/font/google";
import Link from "next/link";
import { LandingFooter } from "@/components/landing/footer";
import { LandingNav } from "@/components/landing/nav";
import { Closing, HowToBeSure, MakersAndOwners, TagsAndCards } from "@/components/landing/sections";
import { Showcase } from "@/components/landing/showcase";
import share from "@/components/landing/media/share.jpg";
import s from "@/components/landing/landing.module.css";
import "@/components/landing/transition.css";

const tenor = Tenor_Sans({ weight: "400", subsets: ["latin", "latin-ext"], display: "swap" });

const title = "Tagit: know it is real, and know its story";
const description =
  "See that a piece is real, who made it and who has owned it. For art, jewellery, fashion and the things people collect.";

export const metadata: Metadata = {
  metadataBase: new URL((process.env.NEXT_PUBLIC_APP_URL || "https://tagitlux.com").trim()),
  title,
  description,
  openGraph: { title, description, url: "/", siteName: "Tagit", type: "website", images: [{ url: share.src, width: share.width, height: share.height, alt: "A gown, a book, a ring, a painting and a bag standing together." }] },
  twitter: { card: "summary_large_image", title, description, images: [share.src] },
};

export default function LandingPage() {
  return (
    <div className={`${s.page} ${tenor.className}`}>
      <LandingNav />
      <main>
        <Showcase>
          <div className={s.intro}>
            <h1>Know that it is real, who made it and who has owned it</h1>
            <div>
              <p>Every piece here has its own page. Lay its card on your phone, or hold your phone to its tag, and the page opens. Choose one and see.</p>
              <Link className={s.button} href="/auth/register">Apply as a maker</Link>
            </div>
          </div>
        </Showcase>
        <HowToBeSure />
        <TagsAndCards font={tenor.style.fontFamily} />
        <MakersAndOwners />
        <Closing />
      </main>
      <LandingFooter />
    </div>
  );
}
