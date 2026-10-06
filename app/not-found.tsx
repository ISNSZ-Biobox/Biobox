import type { Metadata } from "next";
import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Page not found",
};

/**
 * Renders outside `app/(app)`, so there is no sidebar shell here and the
 * centering has to come from this component.
 */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-1 flex-col items-center justify-center gap-4 px-6 py-20 text-center">
      <div className="flex size-12 items-center justify-center rounded-4xl bg-muted">
        <Compass className="size-6 text-muted-foreground" aria-hidden />
      </div>
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-pretty">
        This page does not exist
      </h1>
      <p className="measure text-muted-foreground">
        The link may be out of date, or the entry may have been renamed since it
        was bookmarked. Neither is a dead end.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
        <Button asChild>
          <Link href="/">Back to the dashboard</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/all/">Browse all entries</Link>
        </Button>
      </div>
    </div>
  );
}
