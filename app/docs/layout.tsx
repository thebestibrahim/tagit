import type { Metadata, Viewport } from "next";
import { DocsTheme } from "@/components/docs/theme";
import "./docs.css";

export const metadata: Metadata = {
  title: { default: "Tagit Docs", template: "%s | Tagit Docs" },
  description: "Documents for the Tagit team.",
  robots: { index: false, follow: false },
  manifest: "/api/docs/manifest",
  icons: { apple: "/docs-icon-apple.png" },
  appleWebApp: { capable: true, title: "Tagit Docs", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f4ef" },
    { media: "(prefers-color-scheme: dark)", color: "#131211" },
  ],
};

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="td-root">
      <DocsTheme />
      {children}
    </div>
  );
}
