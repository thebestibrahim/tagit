import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-chrome";
import { meta } from "@/components/landing/meta";
import ForgotPasswordForm from "./ForgotPasswordForm";

export const metadata = meta("/auth/forgot-password", "Reset your password | Tagit", "We will send you a link to choose a new password.");

export default function ForgotPasswordPage() {
  return (
    // The room is painted while the form loads, so nobody sees a blank page.
    <Suspense fallback={<AuthShell>{null}</AuthShell>}>
      <ForgotPasswordForm />
    </Suspense>
  );
}
