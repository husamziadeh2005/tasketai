import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { requireUserId } from "@/lib/data/session";

export const metadata: Metadata = { title: "New password" };

export default async function ResetPasswordPage() {
  // The recovery link signs the user in; without a session there is nothing to reset.
  await requireUserId();
  return <AuthForm mode="reset" />;
}
