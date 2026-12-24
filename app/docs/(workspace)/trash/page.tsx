import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { docsBase, getDocsUser, listDocs } from "@/lib/docs/server";
import { Trash } from "@/components/docs/trash";

export const metadata: Metadata = { title: "Trash" };

export default async function Page() {
  const user = await getDocsUser();
  if (!user) redirect(`${await docsBase()}/signin`);
  return <Trash initial={await listDocs(user.email, null, true)} />;
}
