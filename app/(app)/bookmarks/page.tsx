import type { Metadata } from "next";
import { BookmarksList } from "@/components/dashboard/bookmarks-list";
import { toEntrySummaries } from "@/components/dashboard/entry-summary";
import { getAllEntries } from "@/lib/content/load";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = {
  title: "Bookmarks",
  description: "Entries you starred, stored in this browser only.",
};

export default function BookmarksPage() {
  const entries = toEntrySummaries(getAllEntries());

  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Bookmarks"
        description="Everything you starred, kept on this device so it survives a refresh — and never leaves your browser."
      />

      <BookmarksList entries={entries} />
    </div>
  );
}
