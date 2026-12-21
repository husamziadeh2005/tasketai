import type { Metadata } from "next";
import { ListTodo, SearchX } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { TaskList } from "@/components/tasks/task-list";
import { TaskFilters } from "@/components/tasks/task-filters";
import { QuickAdd } from "@/components/tasks/quick-add";
import { getCompletedTasks, getOpenTasks } from "@/lib/data/queries";
import { getUserContext } from "@/lib/data/session";
import { applyTaskFilter, defaultSort, inView, TASK_SORTS, TASK_VIEWS, type TaskFilter, type TaskSort, type TaskView } from "@/lib/domain/task-views";
import { PRIORITY_VALUES, STATUS_VALUES } from "@/lib/validation/schemas";
import type { Priority, TaskStatus } from "@/types/database";

export const metadata: Metadata = { title: "Tasks" };

const UUID = /^[0-9a-f-]{36}$/i;

const DESCRIPTIONS: Record<TaskView, string> = {
  today: "Due today, overdue, or time-blocked for today.",
  upcoming: "Due or time-blocked after today, soonest first.",
  overdue: "Past their deadline and still open.",
  priorities: "Open tasks marked urgent or high.",
  all: "Every open task.",
  completed: "Most recently completed first.",
};

const EMPTY: Record<TaskView, { title: string; description: string }> = {
  today: { title: "Nothing for today", description: "Add a task below, or give an existing task today's date." },
  upcoming: { title: "Nothing upcoming", description: "Tasks with a future due date or time block appear here." },
  overdue: { title: "Nothing overdue", description: "Every deadline is still ahead of you." },
  priorities: { title: "No high-priority tasks", description: "Mark a task urgent or high to see it here." },
  all: { title: "No open tasks", description: "Capture what's on your mind with the quick add box above." },
  completed: { title: "No completed tasks yet", description: "Tasks you finish show up here." },
};

type Search = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined) {
  return typeof v === "string" ? v : undefined;
}

export default async function TasksPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const ctx = await getUserContext();
  const scoreCtx = { today: ctx.today, nowMinutes: ctx.nowMinutes };

  const rawView = one(sp.view);
  const view: TaskView = TASK_VIEWS.some((v) => v.value === rawView) ? (rawView as TaskView) : "today";
  const rawSort = one(sp.sort);
  const sort: TaskSort = TASK_SORTS.some((s) => s.value === rawSort) ? (rawSort as TaskSort) : defaultSort(view);
  const q = one(sp.q)?.trim().slice(0, 100) || undefined;
  const priority = PRIORITY_VALUES.includes(one(sp.priority) as Priority) ? (one(sp.priority) as Priority) : undefined;
  const status = STATUS_VALUES.includes(one(sp.status) as TaskStatus) ? (one(sp.status) as TaskStatus) : undefined;
  const project = one(sp.project);
  const projectId = project === "none" || (project && UUID.test(project)) ? project : undefined;
  const categoryId = UUID.test(one(sp.category) ?? "") ? one(sp.category) : undefined;
  const tagId = UUID.test(one(sp.tag) ?? "") ? one(sp.tag) : undefined;

  const filter: TaskFilter = { view, q, priority, status, projectId, categoryId, tagId, sort };
  const open = await getOpenTasks();
  const source = view === "completed" ? await getCompletedTasks(q, 300) : open;
  const tasks = applyTaskFilter(source, filter, scoreCtx);

  const counts: Partial<Record<TaskView, number>> = {
    today: open.filter((t) => inView(t, "today", scoreCtx)).length,
    upcoming: open.filter((t) => inView(t, "upcoming", scoreCtx)).length,
    overdue: open.filter((t) => inView(t, "overdue", scoreCtx)).length,
    priorities: open.filter((t) => inView(t, "priorities", scoreCtx)).length,
    all: open.length,
  };

  const filtered = Boolean(q || priority || status || projectId || categoryId || tagId);
  const quickDefaults = {
    dueDate: view === "today" ? ctx.today : undefined,
    projectId: projectId && projectId !== "none" ? projectId : undefined,
  };

  return (
    <div>
      <PageHeader title={TASK_VIEWS.find((v) => v.value === view)!.label} description={DESCRIPTIONS[view]} />
      <div className="space-y-4">
        <TaskFilters view={view} counts={counts} />
        {view !== "completed" ? <QuickAdd defaults={quickDefaults} /> : null}
        <TaskList
          key={`${view}-${sort}`}
          tasks={tasks}
          selectable
          sortable={sort === "manual" && !filtered}
          empty={
            filtered ? (
              <EmptyState
                icon={SearchX}
                title="No tasks match these filters"
                description="Try a different search or clear the filters."
                className="rounded-xl border border-dashed"
              />
            ) : (
              <EmptyState
                icon={ListTodo}
                title={EMPTY[view].title}
                description={EMPTY[view].description}
                className="rounded-xl border border-dashed"
              />
            )
          }
        />
        {sort === "manual" && !filtered && tasks.length > 1 ? (
          <p className="text-xs text-muted-foreground">Drag the handle on a row, or focus it and use the arrow keys, to change the order.</p>
        ) : null}
      </div>
    </div>
  );
}
