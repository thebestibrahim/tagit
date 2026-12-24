import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { docsBase, getDocsUser } from "@/lib/docs/server";
import { SignIn } from "@/components/docs/sign-in";

export const metadata: Metadata = { title: "Sign in" };

export default async function Page({ searchParams }: { searchParams: Promise<{ doc?: string; comment?: string }> }) {
  const base = await docsBase();
  const { doc, comment } = await searchParams;
  const id = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
  const next = id(doc) ? `${base}/d/${doc}${id(comment) ? `?comment=${comment}` : ""}` : base || "/";
  if (await getDocsUser()) redirect(next);
  return <SignIn next={next} />;
}
