import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { docsBase, getDocsUser } from "@/lib/docs/server";
import { FolderPage } from "@/components/docs/folder-page";

export const metadata: Metadata = { title: "Folder" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await getDocsUser())) redirect(`${await docsBase()}/signin`);
  const { id } = await params;
  return <FolderPage key={id} id={id} />;
}
