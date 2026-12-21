"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { QuickAdd } from "@/components/tasks/quick-add";
import { useAppData } from "@/components/app-context";
import { captureNote } from "@/app/actions/notes";

/** Capture a task (with natural-language parsing) or a note without leaving the dashboard. */
export function QuickCapture() {
  const app = useAppData();
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();

  const saveNote = () =>
    startTransition(async () => {
      const r = await captureNote(text);
      if (r.ok) {
        toast.success(r.message ?? "Note saved");
        setText("");
      } else toast.error(r.error);
    });

  return (
    <Tabs defaultValue="task" className="gap-3">
      <TabsList className="w-full">
        <TabsTrigger value="task">Task</TabsTrigger>
        <TabsTrigger value="note">Note</TabsTrigger>
      </TabsList>
      <TabsContent value="task">
        <QuickAdd defaults={{ dueDate: app.today }} placeholder="Add a task for today" />
      </TabsContent>
      <TabsContent value="note" className="space-y-2">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && text.trim()) {
              e.preventDefault();
              saveNote();
            }
          }}
          maxLength={20000}
          rows={3}
          aria-label="Quick note"
          placeholder="Jot down an idea. The first line becomes the title."
          className="bg-card"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Ctrl + Enter to save</span>
          <Button size="sm" onClick={saveNote} disabled={!text.trim() || pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Save note
          </Button>
        </div>
      </TabsContent>
    </Tabs>
  );
}
