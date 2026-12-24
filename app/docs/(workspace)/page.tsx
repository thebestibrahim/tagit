import { redirect } from "next/navigation";
import { docsBase, getDocsUser } from "@/lib/docs/server";
import { Home } from "@/components/docs/home";

export default async function Page() {
  if (!(await getDocsUser())) redirect(`${await docsBase()}/signin`);
  return <Home />;
}
