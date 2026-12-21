"use client";

import Link from "next/link";
import { useActionState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { requestPasswordReset, signIn, signUp, updatePassword } from "@/app/actions/auth";
import { Field } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionResult } from "@/lib/validation/action-result";

type Mode = "login" | "signup" | "forgot" | "reset";

const ACTIONS = { login: signIn, signup: signUp, forgot: requestPasswordReset, reset: updatePassword } as const;

const COPY: Record<Mode, { title: string; subtitle: string; submit: string }> = {
  login: { title: "Welcome back", subtitle: "Sign in to plan your day.", submit: "Sign in" },
  signup: { title: "Create your account", subtitle: "Your workspace is ready the moment you sign up.", submit: "Create account" },
  forgot: { title: "Reset your password", subtitle: "We'll email you a link to choose a new one.", submit: "Send reset link" },
  reset: { title: "Choose a new password", subtitle: "Use at least 8 characters.", submit: "Update password" },
};

interface FormState {
  result: ActionResult | null;
  /** Non-secret values to put back after React resets the form on submit. */
  values: { email: string; fullName: string };
}

export function AuthForm({ mode, next, notice }: { mode: Mode; next?: string; notice?: string }) {
  const [form, action, pending] = useActionState<FormState | null, FormData>(async (prev, formData) => {
    const result = await ACTIONS[mode](prev?.result ?? null, formData);
    return { result, values: { email: String(formData.get("email") ?? ""), fullName: String(formData.get("fullName") ?? "") } };
  }, null);
  const state = form?.result ?? null;
  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const copy = COPY[mode];

  if (state?.ok && state.message) {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 className="mx-auto size-10 text-positive" aria-hidden />
        <h1 className="text-xl font-semibold">{mode === "forgot" ? "Check your inbox" : "Almost there"}</h1>
        <p className="text-sm text-muted-foreground">{state.message}</p>
        <Button variant="outline" className="w-full" nativeButton={false} render={<Link href="/login" />}>
          Back to sign in
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-sm text-muted-foreground">{copy.subtitle}</p>
      </div>

      {notice ? <p className="rounded-lg bg-muted px-3 py-2 text-sm">{notice}</p> : null}
      {state && !state.ok ? (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.error}
        </p>
      ) : null}

      <form action={action} className="grid gap-4" noValidate>
        {next ? <input type="hidden" name="next" value={next} /> : null}
        {mode === "signup" ? (
          <Field id="fullName" label="Your name" error={errors.fullName}>
            <Input
              id="fullName"
              name="fullName"
              autoComplete="name"
              required
              defaultValue={form?.values.fullName}
              aria-invalid={Boolean(errors.fullName)}
            />
          </Field>
        ) : null}
        {mode !== "reset" ? (
          <Field id="email" label="Email" error={errors.email}>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              defaultValue={form?.values.email}
              aria-invalid={Boolean(errors.email)}
            />
          </Field>
        ) : null}
        {mode !== "forgot" ? (
          <Field
            id="password"
            label={mode === "reset" ? "New password" : "Password"}
            error={errors.password}
            hint={mode === "signup" || mode === "reset" ? "At least 8 characters" : undefined}
          >
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              aria-invalid={Boolean(errors.password)}
            />
          </Field>
        ) : null}
        {mode === "reset" ? (
          <Field id="confirm" label="Confirm password" error={errors.confirm}>
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required aria-invalid={Boolean(errors.confirm)} />
          </Field>
        ) : null}
        {mode === "login" ? (
          <Link href="/forgot-password" className="-mt-2 justify-self-end text-sm text-primary hover:underline">
            Forgot password?
          </Link>
        ) : null}
        <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {copy.submit}
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        {mode === "login" ? (
          <>
            New to Tasketai?{" "}
            <Link href="/signup" className="font-medium text-primary hover:underline">
              Create an account
            </Link>
          </>
        ) : mode === "reset" ? null : (
          <>
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-primary hover:underline">
              Sign in
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
