import { docsBase, getDocsUser, listDocs, listFolders } from "@/lib/docs/server";
import { Shell } from "@/components/docs/shell";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const [user, base] = await Promise.all([getDocsUser(), docsBase()]);
  // Each page sends signed-out visitors to sign in, because only the page knows
  // which document they were trying to open.
  if (!user) return children;
  const [docs, folders] = await Promise.all([listDocs(user.email), listFolders(user.email)]);
  return (
    <Shell user={user} base={base} initialDocs={docs} initialFolders={folders}>
      {children}
    </Shell>
  );
}
