import type { Metadata } from "next";
import Link from "next/link";
import { Compass } from "lucide-react";
import { AppShell } from "@/components/app-shell/app-shell";
import { Button } from "@/components/ui/button";
import { getSearchIndex } from "@/lib/content/load";

export const metadata: Metadata = {
  title: "Page not found",
};

/**
 * The served 404 (P2-3).
 *
 * This file sits outside `app/(app)`, so it does not inherit the shell — but with
 * `output: "export"` it is the boundary that produces `404.html`, which is exactly the page a
 * visitor lands on when a bookmarked URL has gone stale. Rendering it bare meant arriving with
 * no sidebar, no header and no search: nowhere to go except two buttons.
 *
 * It now composes the same `AppShell` the app uses, so a dead link keeps the whole navigation.
 * An inner `(app)/not-found.tsx` was tried first and removed: with every route prerendered it
 * compiles into nothing, so it would have been dead code wearing the look of a fix.
 */
export default function NotFound() {
  return (
    <AppShell searchItems={getSearchIndex()}>
      <div className="mx-auto flex max-w-xl flex-col items-center gap-4 py-16 text-center sm:py-24">
        <div className="flex size-12 items-center justify-center rounded-4xl bg-muted">
          <Compass className="size-6 text-muted-foreground" aria-hidden />
        </div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-pretty">
          This page does not exist
        </h1>
        <p className="measure text-muted-foreground">
          The link may be out of date, or the entry may have been renamed since it was bookmarked.
          Neither is a dead end.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Button asChild>
            <Link href="/">Back to the dashboard</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/all/">Browse all entries</Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/flashcards/">Start flashcards</Link>
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
