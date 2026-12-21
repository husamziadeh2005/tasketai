import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3", className)}>
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl leading-tight font-semibold tracking-tight sm:text-[28px]">{title}</h1>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** A quiet titled block: heading, optional count and action, then content. */
export function Section({
  title,
  count,
  action,
  children,
  className,
  id,
}: {
  title: string;
  count?: number;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  const headingId = id ?? `section-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section aria-labelledby={headingId} className={cn("space-y-2.5", className)}>
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h2 id={headingId} className="text-[15px] font-semibold tracking-tight">
          {title}
          {count !== undefined ? <span className="ml-2 text-sm font-normal text-muted-foreground tabular">{count}</span> : null}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
