import type { Metadata } from "next";
import "./docs.css";

export const metadata: Metadata = {
  title: { default: "Tagit Docs", template: "%s | Tagit Docs" },
  description: "Documents for the Tagit team.",
  robots: { index: false, follow: false },
};

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return <div className="td-root">{children}</div>;
}
