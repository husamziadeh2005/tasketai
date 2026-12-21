"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, CheckCircle2, MoreHorizontal, Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { deleteProject, setProjectStatus } from "@/app/actions/organize";
import { toastResult } from "@/lib/toast";
import { ProjectDialog } from "./project-dialog";
import type { ProjectRow } from "@/types/database";

export function NewProjectButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> New project
      </Button>
      {open ? <ProjectDialog open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}

export function ProjectActions({ project, redirectOnDelete, showEdit }: { project: ProjectRow; redirectOnDelete?: boolean; showEdit?: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();
  const status = (s: ProjectRow["status"]) => startTransition(async () => toastResult(await setProjectStatus(project.id, s)));

  return (
    <>
      {showEdit ? (
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          <Pencil /> Edit
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${project.name}`} disabled={pending} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setEditing(true)}>
            <Pencil /> Edit project
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {project.status !== "active" ? (
            <DropdownMenuItem onClick={() => status("active")}>
              <Play /> Mark active
            </DropdownMenuItem>
          ) : null}
          {project.status !== "on_hold" ? (
            <DropdownMenuItem onClick={() => status("on_hold")}>
              <Pause /> Put on hold
            </DropdownMenuItem>
          ) : null}
          {project.status !== "completed" ? (
            <DropdownMenuItem onClick={() => status("completed")}>
              <CheckCircle2 /> Mark completed
            </DropdownMenuItem>
          ) : null}
          {project.status !== "archived" ? (
            <DropdownMenuItem onClick={() => status("archived")}>
              <Archive /> Archive
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}>
            <Trash2 /> Delete project
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {editing ? <ProjectDialog project={project} open={editing} onOpenChange={setEditing} /> : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Delete “${project.name}”?`}
        description="The project and its description are deleted. Its tasks and notes are kept and simply lose this project."
        confirmLabel="Delete project"
        onConfirm={() => deleteProject(project.id)}
        onDone={() => {
          if (redirectOnDelete) router.push("/projects");
        }}
      />
    </>
  );
}
