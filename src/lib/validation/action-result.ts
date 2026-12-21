import type { z } from "zod";

export type ActionResult<T = undefined> =
  { ok: true; message?: string; data?: T } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Flattens a Zod error into { field: firstMessage }. */
export function fieldErrorsFrom(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    if (!result[key]) result[key] = issue.message;
  }
  return result;
}

export function invalid(error: z.ZodError): ActionResult<never> {
  return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrorsFrom(error) };
}

/** Maps Postgres/PostgREST errors to safe, user-facing messages (never leaks internals). */
export function dbError(
  error: { code?: string; message?: string } | null,
  fallback = "Something went wrong. Please try again.",
): ActionResult<never> {
  if (error) console.error("[db]", error.code, error.message);
  switch (error?.code) {
    case "23505":
      return { ok: false, error: "That already exists." };
    case "23503":
      return { ok: false, error: "That item is in use or no longer exists." };
    case "23514":
      return { ok: false, error: "Some values are out of the allowed range." };
    case "42501":
      return { ok: false, error: "You don't have permission to do that." };
    default:
      return { ok: false, error: fallback };
  }
}

export function formDataToObject(formData: FormData): Record<string, string> {
  const obj: Record<string, string> = {};
  formData.forEach((value, key) => {
    if (typeof value === "string" && !key.startsWith("$ACTION")) obj[key] = value;
  });
  return obj;
}
