import type { Metadata } from "next";
import SnapPage from "@/components/handoff/SnapPage";
import { phoneState } from "@/lib/handoff/server";

export const metadata: Metadata = {
  title: "Take photos | Tagit",
  robots: { index: false, follow: false },
  // The address is the key, so it must not travel to other sites.
  referrer: "no-referrer",
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SnapPage token={token} initial={await phoneState(token)} />;
}
