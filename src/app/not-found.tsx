import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="font-heading text-5xl font-semibold tracking-tight">404</p>
      <p className="text-muted-foreground">This page doesn&apos;t exist, or it belongs to another account.</p>
      <Button nativeButton={false} render={<Link href="/dashboard" />}>
        Go to My Day
      </Button>
    </div>
  );
}
