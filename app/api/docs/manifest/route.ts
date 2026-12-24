import { isDocsHost } from "@/lib/docs/shared";

// Served here rather than as app/manifest.ts so only Docs is installable, and
// so the installed app opens at the right address on either host.
export async function GET(request: Request) {
  const root = isDocsHost(request.headers.get("host")?.split(":")[0] ?? "") ? "/" : "/docs";
  return new Response(
    JSON.stringify({
      id: root,
      name: "Tagit Docs",
      short_name: "Tagit Docs",
      description: "Documents for the Tagit team.",
      start_url: root,
      scope: root,
      display: "standalone",
      background_color: "#f6f4ef",
      theme_color: "#f6f4ef",
      icons: [
        { src: "/docs-icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/docs-icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/docs-icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    }),
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600", Vary: "Host" } }
  );
}
