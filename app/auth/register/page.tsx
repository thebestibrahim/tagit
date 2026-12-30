import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-chrome";
import { meta } from "@/components/landing/meta";
import RegisterForm from "./RegisterForm";

export const metadata = meta("/auth/register", "Apply as a maker | Tagit", "Tell us what you make and how many in a year. We reply within 24 hours.");

export default function RegisterPage() {
  return (
    // The room is painted while the form loads, so nobody sees a blank page.
    <Suspense fallback={<AuthShell paint="blue" room={null} caption="The page your first piece could have" wide>{null}</AuthShell>}>
      <RegisterForm />
    </Suspense>
  );
}
