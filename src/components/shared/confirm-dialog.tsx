"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toastResult } from "@/lib/toast";
import type { ActionResult } from "@/lib/validation/action-result";

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => Promise<ActionResult>;
  /** Render prop for the trigger; receives an `open` callback. Omit when controlled. */
  trigger?: (open: () => void) => React.ReactNode;
  /** Controlled mode (e.g. opened from a menu item that unmounts). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onDone?: () => void;
}

/** Confirmation step for destructive actions. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel = "Delete",
  onConfirm,
  trigger,
  open: controlled,
  onOpenChange,
  onDone,
}: ConfirmDialogProps) {
  const [internal, setInternal] = useState(false);
  const open = controlled ?? internal;
  const setOpen = (v: boolean) => (onOpenChange ? onOpenChange(v) : setInternal(v));
  const [pending, startTransition] = useTransition();

  return (
    <>
      {trigger?.(() => setOpen(true))}
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await onConfirm();
                  toastResult(result);
                  if (result.ok) {
                    setOpen(false);
                    onDone?.();
                  }
                })
              }
            >
              {pending ? <Loader2 className="animate-spin" /> : null}
              {confirmLabel}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
