import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ListTodo, NotebookPen } from "lucide-react";
import { Section } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { COLOR_CLASSES, EntityBadge } from "@/components/shared/visual";
import { ProjectActions } from "@/components/projects/project-actions";
import { TaskList } from "@/components/tasks/task-list";
import { QuickAdd } from "@/components/tasks/quick-add";
import { Button } from "@/components/ui/button";
import { getLookups, getProjectNotes, getProjectTasks } from "@/lib/data/queries";
import { getUserContext } from "@/lib/data/session";
import { diffDays, formatDate, relativeDay } from "@/lib/domain/dates";
import { isOverdue } from "@/lib/domain/tasks";
import { taskProgress } from "@/lib/domain/progress";
import { cn } from "@/lib/utils";

const STATUS_LABEL = { active: "Active", on_hold: "On hold", completed: "Completed", archived: "Archived" } as const;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const { projects } = await getLookups();
  return { title: projects.find((p) => p.id === id)?.name ?? "Project" };
}

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await getUserContext();
  const { projects } = await getLookups();
  const project = projects.find((p) => p.id === id);
  if (!project) notFound();

  const [tasks, notes] = await Promise.all([getProjectTasks(id), getProjectNotes(id)]);
  const open = tasks.filter((t) => t.status !== "done");
  const done = tasks.filter((t) => t.status === "done").sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));
  const overdue = open.filter((t) => isOverdue(t, ctx.today, ctx.nowMinutes)).length;
  const progress = taskProgress(tasks);
  const daysLeft = project.deadline ? diffDays(ctx.today, project.deadline) : null;
  const c = COLOR_CLASSES[project.color];
  const estimateLeft = open.reduce((s, t) => s + (t.estimated_minutes ?? 0), 0);

  return (
    <div className="space-y-6">
      <Link href="/projects" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden /> Projects
      </Link>

      <div className="flex flex-wrap items-start gap-4">
        <EntityBadge icon={project.icon} color={project.color} className="size-11 [&_svg]:size-5" />
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-2xl leading-tight font-semibold tracking-tight sm:text-[28px]">{project.name}</h1>
          <p className="text-sm text-muted-foreground">
            {STATUS_LABEL[project.status]}
            {project.start_date ? ` · Started ${formatDate(project.start_date, ctx.today)}` : ""}
            {project.deadline ? ` · Deadline ${formatDate(project.deadline, ctx.today)}` : ""}
          </p>
          {project.description ? <p className="max-w-2xl pt-1 text-sm">{project.description}</p> : null}
        </div>
        <div className="flex items-center gap-1">
          <ProjectActions project={project} redirectOnDelete showEdit />
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
          <div>
            <p className="text-xs text-muted-foreground">Progress</p>
            <p className="text-3xl font-semibold tracking-tight">{progress.percent}%</p>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Done</dt>
              <dd className="font-semibold tabular">
                {progress.done} <span className="font-normal text-muted-foreground">of {progress.total}</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Overdue</dt>
              <dd className={cn("font-semibold tabular", overdue && "text-destructive")}>{overdue}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Estimated work left</dt>
              <dd className="font-semibold tabular">{estimateLeft ? `${Math.round((estimateLeft / 60) * 10) / 10}h` : "–"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Deadline</dt>
              <dd className={cn("font-semibold", daysLeft !== null && daysLeft < 0 && project.status !== "completed" && "text-destructive")}>
                {daysLeft === null ? "None" : daysLeft < 0 ? `${-daysLeft}d ago` : daysLeft === 0 ? "Today" : `in ${daysLeft}d`}
              </dd>
            </div>
          </dl>
        </div>
        <div
          className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={progress.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Project progress"
        >
          <div className={cn("h-full rounded-full", c.bar)} style={{ width: `${progress.percent}%` }} />
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-6">
          <Section title="Tasks" count={open.length}>
            <QuickAdd defaults={{ projectId: project.id }} placeholder={`Add to ${project.name} — try “Draft outline friday ~2h”`} />
            <TaskList
              tasks={open}
              sortable
              selectable
              hideProject
              empty={
                <EmptyState
                  icon={ListTodo}
                  title="No open tasks"
                  description="Add the next step for this project above."
                  className="rounded-xl border border-dashed"
                />
              }
            />
          </Section>
          {done.length ? (
            <details className="group">
              <summary className="cursor-pointer list-none text-sm font-medium text-muted-foreground hover:text-foreground">
                <span className="group-open:hidden">Show {done.length} completed</span>
                <span className="hidden group-open:inline">Hide completed</span>
              </summary>
              <div className="mt-3">
                <TaskList tasks={done.slice(0, 100)} hideProject />
              </div>
            </details>
          ) : null}
        </div>

        <aside className="space-y-6">
          <Section
            title="Notes"
            count={notes.length}
            action={
              <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={`/notes?new=1&project=${project.id}`} />}>
                <NotebookPen /> New
              </Button>
            }
          >
            {notes.length ? (
              <ul className="space-y-1.5">
                {notes.map((n) => (
                  <li key={n.id}>
                    <Link href={`/notes?note=${n.id}`} className="block rounded-lg border bg-card px-3 py-2 hover:bg-muted/50">
                      <p className="truncate text-sm font-medium">{n.title || n.content.split("\n")[0] || "Untitled"}</p>
                      <p className="text-xs text-muted-foreground">Edited {relativeDay(n.updated_at.slice(0, 10), ctx.today)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No notes linked to this project.</p>
            )}
          </Section>
          {project.notes ? (
            <Section title="Project notes">
              <p className="rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-wrap">{project.notes}</p>
            </Section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
