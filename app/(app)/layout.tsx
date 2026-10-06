import type { ReactNode } from "react";
import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { SiteHeader } from "@/components/app-shell/site-header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { getSearchIndex } from "@/lib/content/load";

export default function AppLayout({ children }: { children: ReactNode }) {
  // The search index is resolved at build time and handed to the client palette.
  const searchItems = getSearchIndex();

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <SiteHeader searchItems={searchItems} />
        {/*
          The gutter is `--page-px` (1rem / 1.5rem / 2rem across the breakpoints) rather than a
          `px-4 sm:px-6 lg:px-8` triple, because full-bleed sticky children need to mirror it
          exactly: `library-view.tsx` cancels it with `margin-inline: calc(var(--page-px) * -1)`.
          Keeping the gutter in one variable is what stops those two files drifting apart.
        */}
        <main className="flex-1 px-[var(--page-px)] py-6">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
