import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-chrome";
import { meta } from "@/components/landing/meta";
import ResetPasswordForm from "./ResetPasswordForm";

export const metadata = meta("/auth/reset-password", "Choose a new password | Tagit", "Choose a new password for your Tagit account.");

export default function ResetPasswordPage() {
  return (
    // The room is painted while the form loads, so nobody sees a blank page.
    <Suspense fallback={<AuthShell>{null}</AuthShell>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
