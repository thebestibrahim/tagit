import { Wordmark } from "@/components/ui/Wordmark";

export default function DocsNotFound() {
  return (
    <main className="td-center">
      <Wordmark height={22} withIcon />
      <h1 className="page-title">This page is not available</h1>
      <p className="page-desc">The link may have been turned off, or the document was removed. Ask the person who shared it for a new one.</p>
    </main>
  );
}
