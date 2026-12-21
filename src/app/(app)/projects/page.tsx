import type { Metadata } from "next";
import Link from "next/link";
import { FolderKanban } from "lucide-react";
import { PageHeader, Section } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { COLOR_CLASSES, EntityBadge } from "@/components/shared/visual";
import { NewProjectButton, ProjectActions } from "@/components/projects/project-actions";
import { getLookups, getProjectStats, type ProjectStats } from "@/lib/data/queries";
import { getUserContext } from "@/lib/data/session";
import { diffDays, formatDate, relativeDay } from "@/lib/domain/dates";
import { cn } from "@/lib/utils";
import type { ProjectRow } from "@/types/database";

export const metadata: Metadata = { title: "Projects" };

const STATUS_LABEL: Record<ProjectRow["status"], string> = { active: "Active", on_hold: "On hold", completed: "Completed", archived: "Archived" };

function ProjectCard({ project, stats, today }: { project: ProjectRow; stats?: ProjectStats; today: string }) {
  const s = stats ?? { total: 0, done: 0, open: 0, overdue: 0, percent: 0, nextDue: null };
  const daysLeft = project.deadline ? diffDays(today, project.deadline) : null;
  const c = COLOR_CLASSES[project.color];
  return (
    <li className="group relative flex flex-col rounded-xl border bg-card p-4 transition-colors hover:border-foreground/20">
      <div className="flex items-start gap-3">
        <EntityBadge icon={project.icon} color={project.color} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-semibold">
            <Link
              href={`/projects/${project.id}`}
              className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring/50"
            >
              {project.name}
            </Link>
          </h3>
          <p className="text-xs text-muted-foreground">
            {project.status !== "active" ? `${STATUS_LABEL[project.status]} · ` : ""}
            {s.open} open · {s.done} done
          </p>
        </div>
        <div className="relative z-10">
          <ProjectActions project={project} />
        </div>
      </div>
      {project.description ? <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{project.description}</p> : null}
      <div className="mt-auto pt-4">
        <div className="mb-1.5 flex items-baseline justify-between text-xs">
          <span className="font-medium tabular">{s.percent}%</span>
          <span className="text-muted-foreground">
            {s.overdue ? <span className="font-medium text-destructive">{s.overdue} overdue · </span> : null}
            {daysLeft === null ? (
              s.nextDue ? (
                `Next due ${relativeDay(s.nextDue, today).replace(/^(Today|Tomorrow|Yesterday)$/, (w) => w.toLowerCase())}`
              ) : (
                "No deadline"
              )
            ) : daysLeft < 0 ? (
              <span className="text-destructive">Deadline passed {formatDate(project.deadline!)}</span>
            ) : daysLeft === 0 ? (
              "Deadline today"
            ) : (
              `${daysLeft} day${daysLeft === 1 ? "" : "s"} to deadline`
            )}
          </span>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={s.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${project.name} progress`}
        >
          <div className={cn("h-full rounded-full", c.bar)} style={{ width: `${s.percent}%` }} />
        </div>
      </div>
    </li>
  );
}

export default async function ProjectsPage() {
  const ctx = await getUserContext();
  const [{ projects }, stats] = await Promise.all([getLookups(), getProjectStats()]);
  const groups = [
    { title: "Active", items: projects.filter((p) => p.status === "active" || p.status === "on_hold") },
    { title: "Completed", items: projects.filter((p) => p.status === "completed") },
    { title: "Archived", items: projects.filter((p) => p.status === "archived") },
  ];

  return (
    <div>
      <PageHeader
        title="Projects"
        description="Progress is the share of a project's tasks that are done (cancelled tasks don't count)."
        actions={<NewProjectButton />}
      />
      {projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description="Create a project to group tasks for a course, a startup, a certification or anything else."
          action={<NewProjectButton />}
          className="rounded-xl border border-dashed"
        />
      ) : (
        <div className="space-y-8">
          {groups
            .filter((g) => g.items.length)
            .map((g) => (
              <Section key={g.title} title={g.title} count={g.items.length}>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {g.items.map((p) => (
                    <ProjectCard key={p.id} project={p} stats={stats.get(p.id)} today={ctx.today} />
                  ))}
                </ul>
              </Section>
            ))}
        </div>
      )}
    </div>
  );
}
