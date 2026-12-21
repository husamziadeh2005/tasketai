import { toast } from "sonner";
import type { ActionResult } from "@/lib/validation/action-result";

export function toastResult(result: ActionResult<unknown>) {
  if (result.ok) {
    if (result.message) toast.success(result.message);
  } else {
    toast.error(result.error);
  }
}
