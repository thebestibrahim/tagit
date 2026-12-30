import type { Metadata } from "next";
import share from "./media/share.jpg";

/** Title, description and shared picture for a public page. */
export function meta(path: string, title: string, description: string): Metadata {
  return {
    metadataBase: new URL((process.env.NEXT_PUBLIC_APP_URL || "https://tagitlux.com").trim()),
    title,
    description,
    openGraph: { title, description, url: path, siteName: "Tagit", type: "website", images: [{ url: share.src, width: share.width, height: share.height, alt: "A painting, a book, a gown, a ring and a bag standing together." }] },
    twitter: { card: "summary_large_image", title, description, images: [share.src] },
  };
}
