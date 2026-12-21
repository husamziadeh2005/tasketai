"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { formDataToObject, invalid, type ActionResult } from "@/lib/validation/action-result";
import { emailSchema, newPasswordSchema, signInSchema, signUpSchema } from "@/lib/validation/schemas";

/** Public origin used in password-reset links. Prefers the configured site URL. */
async function siteUrl() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured && !configured.includes("localhost")) return configured.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : (configured ?? "http://localhost:3000");
}

/** Only same-site relative redirects (prevents open redirects). */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/dashboard";
}

const TOO_MANY: ActionResult = { ok: false, error: "Too many attempts. Wait a minute and try again." };

export async function signIn(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  if (!rateLimit(await clientKey("signin"), 10, 60_000)) return TOO_MANY;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "over_request_rate_limit") return TOO_MANY;
    // Same message for unknown email and wrong password (no account enumeration).
    return { ok: false, error: "Incorrect email or password." };
  }
  redirect(safeNext(formData.get("next")));
}

export async function signUp(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  if (!rateLimit(await clientKey("signup"), 5, 10 * 60_000)) return TOO_MANY;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName } },
  });
  if (error) {
    if (error.code === "weak_password") return { ok: false, error: "Choose a stronger password.", fieldErrors: { password: "Too weak" } };
    if (error.code === "user_already_exists" || error.code === "email_exists") {
      return { ok: false, error: "An account with this email already exists. Sign in instead." };
    }
    if (error.code === "over_request_rate_limit" || error.code === "over_email_send_rate_limit") return TOO_MANY;
    console.error("[auth] signUp", error.code, error.message);
    return { ok: false, error: "Could not create your account. Please try again." };
  }
  // Email confirmation is disabled for this project, so sign-up returns a session.
  if (data.session) redirect("/dashboard");
  // Fallback if confirmation is ever re-enabled in Supabase.
  return { ok: true, message: "Account created. Sign in to continue." };
}

export async function requestPasswordReset(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = emailSchema.safeParse(String(formData.get("email") ?? ""));
  if (!parsed.success) return { ok: false, error: "Enter a valid email address.", fieldErrors: { email: "Invalid email" } };
  if (!rateLimit(await clientKey("reset"), 3, 10 * 60_000)) return TOO_MANY;

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${await siteUrl()}/auth/confirm?next=/reset-password`,
  });
  if (error) console.error("[auth] reset", error.code, error.message);
  // Same response whether or not the account exists (no account enumeration).
  return { ok: true, message: "If an account exists for that email, a reset link is on its way." };
}

export async function updatePassword(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = newPasswordSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return { ok: false, error: "Your reset link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { ok: false, error: "Choose a password different from your current one." };
    if (error.code === "weak_password") return { ok: false, error: "Choose a stronger password." };
    return { ok: false, error: "Could not update your password. Please try again." };
  }
  redirect("/dashboard?password=updated");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
