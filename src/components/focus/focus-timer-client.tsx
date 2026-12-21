"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** The timer reads its saved state from localStorage, so it renders only in the browser. */
export const FocusTimerClient = dynamic(() => import("./focus-timer").then((m) => m.FocusTimer), {
  ssr: false,
  loading: () => <Skeleton className="h-[520px] rounded-2xl" />,
});
