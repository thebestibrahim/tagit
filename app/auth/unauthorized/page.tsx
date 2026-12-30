import Link from "next/link";
import { redirect } from "next/navigation";
import { Site } from "@/components/landing/site";
import s from "@/components/landing/landing.module.css";
import { getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function UnauthorizedPage() {
  const user = await getUser();

  // Admins have no brand dashboard — send them to where they belong
  // instead of stranding them on a dead-end "Back to sign in" screen.
  if (user?.app_metadata?.role === "tagit_admin") {
    redirect("/admin");
  }

  // A logged-in company that landed here is almost always pending approval.
  // Tell them that, rather than the generic "permission" message.
  let pending = false;
  if (user) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("companies")
      .select("status")
      .eq("id", user.id)
      .single() as { data: { status: string } | null };
    pending = data?.status === "pending";
  }

  const heading = pending ? "Account under review" : "You cannot open this page";
  const message = pending
    ? "We are reading your application, and will email you as soon as it is approved."
    : "Your account does not have access to it. If you think it should, write to business@tagitlux.com.";
  const ctaHref = user ? "/" : "/auth/login";
  const ctaLabel = user ? "Back to home" : "Back to sign in";

  return (
    <Site room="burgundy" closing={false}>
      <section className={s.plainTop}>
        <h1>{heading}</h1>
        <p>{message}</p>
        <Link href={ctaHref} className={s.button}>
          {ctaLabel}
        </Link>
      </section>
    </Site>
  );
}
