import type { Metadata } from "next";
import { BookmarksList } from "@/components/dashboard/bookmarks-list";
import { toEntrySummaries } from "@/components/dashboard/entry-summary";
import { getAllEntries } from "@/lib/content/load";

export const metadata: Metadata = {
  title: "Bookmarks",
  description: "Entries you starred, stored in this browser only.",
};

export default function BookmarksPage() {
  const entries = toEntrySummaries(getAllEntries());

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          Bookmarks
        </h1>
        <p className="measure text-muted-foreground">
          Everything you starred, kept on this device so it survives a refresh —
          and never leaves your browser.
        </p>
      </header>

      <BookmarksList entries={entries} />
    </div>
  );
}
