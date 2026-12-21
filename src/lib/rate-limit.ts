import "server-only";
import { headers } from "next/headers";

/**
 * Small sliding-window limiter kept in memory per server instance. It blunts
 * bursts (password guessing, accidental loops) on top of Supabase Auth's own
 * limits; it is not a distributed quota, so state resets on cold starts.
 */
const buckets = new Map<string, number[]>();

export async function clientKey(scope: string): Promise<string> {
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return `${scope}:${ip}`;
}

/** Returns true when the call is allowed. */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.every((t) => now - t >= windowMs)) buckets.delete(k);
  }
  return true;
}
