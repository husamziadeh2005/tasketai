"use client";

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" className="mx-auto mt-16 flex max-w-md flex-col items-center gap-3 rounded-xl border bg-card p-8 text-center">
      <TriangleAlert className="size-8 text-warning" aria-hidden />
      <h2 className="text-lg font-semibold">This page didn&apos;t load</h2>
      <p className="text-sm text-muted-foreground">Your data is safe. Check your connection and try again.</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
