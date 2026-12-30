import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-chrome";
import { meta } from "@/components/landing/meta";
import LoginForm from "./LoginForm";

export const metadata = meta("/auth/login", "Sign in | Tagit", "Sign in to add pieces and see the ones you have made.");

export default function LoginPage() {
  return (
    // The room is painted while the form loads, so nobody sees a blank page.
    <Suspense fallback={<AuthShell>{null}</AuthShell>}>
      <LoginForm />
    </Suspense>
  );
}
