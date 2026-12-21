import Link from "next/link";
import { cn } from "@/lib/utils";

/** Wordmark: a ticked square whose tick ends in the saffron "now" dot. */
export function Logo({ className, href = "/dashboard" }: { className?: string; href?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2 rounded-md focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
        className,
      )}
      aria-label="Tasketai home"
    >
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
        <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" className="fill-primary" />
        <path
          d="M7.5 12.4 10.6 15.3 15.4 9.2"
          fill="none"
          className="stroke-primary-foreground"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="17.6" cy="7" r="2.1" className="fill-now" />
      </svg>
      <span className="font-heading text-[17px] font-semibold tracking-tight">Tasketai</span>
    </Link>
  );
}
