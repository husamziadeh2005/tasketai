import { Logo } from "@/components/layout/logo";

/** A sample day used only as an illustration on the sign-in screens. */
const SAMPLE_DAY = [
  { start: 9, end: 11, label: "Database revision", tone: "bg-p-high" },
  { start: 11, end: 12.5, label: "Pitch deck", tone: "bg-p-urgent" },
  { start: 13.5, end: 15.5, label: "Build auth flow", tone: "bg-primary-foreground/80" },
  { start: 15.5, end: 17, label: "Cert practice", tone: "bg-p-medium" },
];
const FIRST = 8;
const LAST = 18;

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-5 py-8 sm:px-10">
        <Logo href="/login" />
        <main className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </main>
        <p className="text-center text-xs text-muted-foreground">Your tasks are private to your account.</p>
      </div>

      <div className="relative hidden overflow-hidden bg-primary text-primary-foreground lg:flex lg:flex-col lg:justify-between lg:p-12" aria-hidden>
        <p className="max-w-md font-heading text-[34px] leading-[1.1] font-semibold tracking-tight">
          Know what to do next, and whether today still fits.
        </p>

        <div className="relative mt-10">
          <div className="grid grid-cols-[repeat(10,minmax(0,1fr))] text-[11px] text-primary-foreground/60 tabular">
            {Array.from({ length: LAST - FIRST }, (_, i) => (
              <span key={i} className="border-l border-primary-foreground/15 pl-1.5">
                {String(FIRST + i).padStart(2, "0")}
              </span>
            ))}
          </div>
          <div className="relative mt-3 h-44">
            {SAMPLE_DAY.map((b, i) => (
              <div
                key={b.label}
                className="absolute flex h-9 items-center rounded-md bg-primary-foreground/10 pr-2 text-xs font-medium backdrop-blur-sm"
                style={{
                  left: `${((b.start - FIRST) / (LAST - FIRST)) * 100}%`,
                  width: `${((b.end - b.start) / (LAST - FIRST)) * 100}%`,
                  top: `${i * 2.6}rem`,
                }}
              >
                <span className={`mr-2 h-full w-1 shrink-0 rounded-l-md ${b.tone}`} />
                <span className="truncate">{b.label}</span>
              </div>
            ))}
            <div className="absolute top-[-0.75rem] bottom-0 w-px bg-now" style={{ left: `${((12.6 - FIRST) / (LAST - FIRST)) * 100}%` }}>
              <span className="absolute -top-1 -left-[5px] size-[11px] rounded-full bg-now" />
            </div>
          </div>
        </div>

        <p className="max-w-md text-sm text-primary-foreground/75">
          Tasks, calendar, habits, focus sessions and notes in one place, with a daily plan built from your own deadlines and priorities.
        </p>
      </div>
    </div>
  );
}
