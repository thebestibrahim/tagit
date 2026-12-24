import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { docsBase, getDocsUser } from "@/lib/docs/server";
import { SignIn } from "@/components/docs/sign-in";

export const metadata: Metadata = { title: "Sign in" };

export default async function Page({ searchParams }: { searchParams: Promise<{ doc?: string }> }) {
  const base = await docsBase();
  const { doc } = await searchParams;
  const next = doc && /^[0-9a-f-]{36}$/i.test(doc) ? `${base}/d/${doc}` : base || "/";
  if (await getDocsUser()) redirect(next);
  return <SignIn next={next} />;
}
