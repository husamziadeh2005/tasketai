import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TIMEZONE, minutesOfDayIn, todayIn, type ISODate } from "@/lib/domain/dates";
import type { PreferencesRow, ProfileRow } from "@/types/database";

export type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface UserContext {
  supabase: Supabase;
  userId: string;
  email: string;
  profile: ProfileRow;
  prefs: PreferencesRow;
  timezone: string;
  /** Today's date in the user's time zone. */
  today: ISODate;
  /** Minutes since local midnight, in the user's time zone. */
  nowMinutes: number;
}

/**
 * Verifies the session (getClaims checks the JWT signature) and returns the
 * user id, or redirects to /login. Every Server Action calls this first.
 */
export const requireUserId = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (error || !sub) redirect("/login");
  const metadata = (data.claims.user_metadata ?? {}) as { full_name?: string };
  return { supabase, userId: sub, email: (data.claims.email as string | undefined) ?? "", fullName: metadata.full_name ?? null };
});

/**
 * Loads the signed-in user's profile and preferences once per request. On a
 * user's first visit it creates their Tasketai profile, preferences and
 * starter categories/projects (tk_bootstrap is idempotent).
 */
export const getUserContext = cache(async (): Promise<UserContext> => {
  const { supabase, userId, email, fullName } = await requireUserId();

  // Next.js memoizes identical GET fetches for the whole render pass, so the
  // re-read after bootstrap passes its own abort signal to skip the cached
  // (empty) first result.
  const load = (fresh = false) => {
    const signal = fresh ? new AbortController().signal : undefined;
    const profileQuery = supabase.from("tk_profiles").select("*").eq("id", userId);
    const prefsQuery = supabase.from("tk_preferences").select("*").eq("user_id", userId);
    return Promise.all([
      (signal ? profileQuery.abortSignal(signal) : profileQuery).maybeSingle(),
      (signal ? prefsQuery.abortSignal(signal) : prefsQuery).maybeSingle(),
    ]);
  };

  let [{ data: profile, error: profileError }, { data: prefs, error: prefsError }] = await load();
  if (!profile || !prefs) {
    const { error } = await supabase.rpc("tk_bootstrap", { p_full_name: fullName ?? undefined, p_timezone: DEFAULT_TIMEZONE });
    if (error) {
      console.error("[session] bootstrap", error.code, error.message);
      throw new Error("Could not set up your workspace. Please reload.");
    }
    [{ data: profile, error: profileError }, { data: prefs, error: prefsError }] = await load(true);
  }
  if (!profile || !prefs) {
    console.error("[session] load", profileError?.code, profileError?.message, prefsError?.code, prefsError?.message);
    throw new Error("Could not load your workspace. Please reload.");
  }

  const timezone = profile.timezone || DEFAULT_TIMEZONE;
  const now = new Date();
  return {
    supabase,
    userId,
    email,
    profile,
    prefs,
    timezone,
    today: todayIn(timezone, now),
    nowMinutes: minutesOfDayIn(timezone, now),
  };
});
