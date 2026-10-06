import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { getSearchIndex } from "@/lib/content/load";

export default function AppLayout({ children }: { children: ReactNode }) {
  // The search index is resolved at build time and handed to the client palette.
  const searchItems = getSearchIndex();

  return <AppShell searchItems={searchItems}>{children}</AppShell>;
}
