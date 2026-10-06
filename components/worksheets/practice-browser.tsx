"use client";

import { useCallback } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { Worksheet } from "@/lib/content/types";

/**
 * pdf.js plus react-pdf is by far the heaviest dependency in the app, so the
 * viewer is a client-only dynamic import: it is in no initial bundle and is only
 * fetched the first time a worksheet is opened. `ssr: false` is what keeps it off
 * the server render, and the importing module has to be a client component.
 */
const WorksheetViewer = dynamic(
  () =>
    import("@/components/worksheets/worksheet-viewer").then(
      (module) => module.WorksheetViewer,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="space-y-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-[60vh] w-full" />
      </div>
    ),
  },
);

/**
 * Opens the PDF viewer for `?worksheet=<id>`.
 *
 * The query string is the single source of truth, so a direct link (or a
 * refresh, or a shared URL) opens the same worksheet. Closing replaces the
 * parameter instead of pushing a new entry, which makes the browser Back button
 * behave like "close the viewer".
 *
 * Mounted inside a `<Suspense>` boundary by the page, as `useSearchParams()`
 * requires during a static export.
 */
export function PracticeBrowser({ worksheets }: { worksheets: Worksheet[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const requestedId = params.get("worksheet");

  // An id that no longer exists opens nothing at all, rather than crashing.
  const worksheet = requestedId
    ? (worksheets.find((item) => item.id === requestedId) ?? null)
    : null;

  const close = useCallback(() => {
    // Trailing slash preserved: `trailingSlash: true` is on for the whole site.
    router.replace("/resources/practice/", { scroll: false });
  }, [router]);

  if (!worksheet) return null;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      {/*
        P0-14 — one scroll container, not two. The dialog itself no longer scrolls; it is a fixed
        `92dvh` column, and the PDF pane below is the only thing that scrolls (`flex-1 min-h-0`).
        Previously the dialog scrolled AND the pane scrolled, so on a phone a drag could hand off
        from one to the other mid-gesture.
      */}
      <DialogContent className="flex max-h-[92dvh] flex-col gap-3 overflow-hidden sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{worksheet.title}</DialogTitle>
          <DialogDescription>{worksheet.description}</DialogDescription>
        </DialogHeader>
        {/* Keyed by id so switching worksheets resets page and zoom. */}
        <WorksheetViewer key={worksheet.id} worksheet={worksheet} />
      </DialogContent>
    </Dialog>
  );
}
