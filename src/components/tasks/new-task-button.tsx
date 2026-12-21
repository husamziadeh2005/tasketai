"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTaskHost } from "./task-host";
import type { TaskDefaults } from "./task-dialog";

export function NewTaskButton({
  defaults,
  label = "New task",
  variant = "default",
}: {
  defaults?: TaskDefaults;
  label?: string;
  variant?: "default" | "outline";
}) {
  const { newTask } = useTaskHost();
  return (
    <Button variant={variant} onClick={() => newTask(defaults)}>
      <Plus /> {label}
    </Button>
  );
}
