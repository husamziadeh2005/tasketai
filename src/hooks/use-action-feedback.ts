"use client";

import { useEffect, useRef } from "react";
import { toastResult } from "@/lib/toast";
import type { ActionResult } from "@/lib/validation/action-result";

/** Toasts each new action result once and calls onSuccess for successful ones. */
export function useActionFeedback(state: ActionResult<unknown> | null, onSuccess?: () => void) {
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  });
  useEffect(() => {
    if (!state) return;
    toastResult(state);
    if (state.ok) onSuccessRef.current?.();
  }, [state]);
}
