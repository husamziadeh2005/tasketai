import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { GoalsBoard } from "@/components/goals/goals-board";
import { getGoalLinks, getLookups, getOpenTasks } from "@/lib/data/queries";

export const metadata: Metadata = { title: "Goals" };

export default async function GoalsPage() {
  const [{ goals }, links, open] = await Promise.all([getLookups(), getGoalLinks(), getOpenTasks()]);
  const taskOptions = open.map((t) => ({ id: t.id, title: t.title, status: t.status, due_date: t.due_date }));
  return (
    <div>
      <PageHeader title="Goals" description="What you're working towards, and how far along you are." />
      <GoalsBoard goals={goals} links={links} taskOptions={taskOptions} />
    </div>
  );
}
