import type { Metadata } from "next";
import Link from "next/link";
import { Site } from "@/components/landing/site";
import s from "@/components/landing/landing.module.css";

export const metadata: Metadata = { title: "Page not found | Tagit" };

export default function NotFound() {
  return (
    <Site room="burgundy" closing={false}>
      <section className={s.plainTop}>
        <h1>There is nothing at this address</h1>
        <p>It may have been typed wrongly, or the page may have moved. If you were opening the page of a piece, hold your phone to its tag again.</p>
        <Link className={s.button} href="/">Go to the first page</Link>
      </section>
    </Site>
  );
}
