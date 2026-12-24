import { redirect } from "next/navigation";
import { docsBase, getDocsUser, listDocs, listFolders } from "@/lib/docs/server";
import { Shell } from "@/components/docs/shell";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const [user, base] = await Promise.all([getDocsUser(), docsBase()]);
  if (!user) redirect(`${base}/signin`);
  const [docs, folders] = await Promise.all([listDocs(user.email), listFolders(user.email)]);
  return (
    <Shell user={user} base={base} initialDocs={docs} initialFolders={folders}>
      {children}
    </Shell>
  );
}
