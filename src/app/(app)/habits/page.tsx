import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { HabitsBoard } from "@/components/habits/habits-board";
import { getHabits } from "@/lib/data/queries";
import { getUserContext } from "@/lib/data/session";
import { addDays } from "@/lib/domain/dates";
import { completionRate, currentStreak, longestStreak } from "@/lib/domain/habits";

export const metadata: Metadata = { title: "Habits" };

export default async function HabitsPage() {
  const { today } = await getUserContext();
  const { habits, completions } = await getHabits(400);
  const byHabit = new Map<string, Set<string>>();
  for (const c of completions) {
    if (!byHabit.has(c.habit_id)) byHabit.set(c.habit_id, new Set());
    byHabit.get(c.habit_id)!.add(c.completed_on);
  }
  const views = habits.map((habit) => {
    const done = byHabit.get(habit.id) ?? new Set<string>();
    const created = habit.created_at.slice(0, 10);
    // An unfinished today isn't a miss yet.
    const to = done.has(today) ? today : addDays(today, -1);
    const from30 = addDays(today, -29) > created ? addDays(today, -29) : created;
    return {
      habit,
      done: [...done].filter((d) => d >= addDays(today, -100)),
      streak: currentStreak(habit.days_of_week, done, today),
      longest: longestStreak(habit.days_of_week, done, addDays(today, -400), today),
      rate30: completionRate(habit.days_of_week, done, from30, to),
    };
  });
  return (
    <div>
      <PageHeader title="Habits" description="Tick off today, or fix the last few days. Streaks only count the days a habit is scheduled." />
      <HabitsBoard habits={views} />
    </div>
  );
}
