import type { ReactNode } from "react";
import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { MobileNav } from "@/components/app-shell/mobile-nav";
import { SiteHeader } from "@/components/app-shell/site-header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import type { SearchDoc } from "@/lib/content/types";

/**
 * The application chrome: sidebar, sticky header, main region, mobile bar.
 *
 * Extracted from `app/(app)/layout.tsx` so it can also be used by `app/not-found.tsx`. That
 * file sits *outside* the `(app)` route group, so under `output: "export"` it is the boundary
 * that produces the served `404.html` — and without this component a broken URL would render
 * with no navigation at all. (`not-found.tsx` inside the group looked like the fix, but it
 * compiles into nothing when every route is prerendered, so it was removed.)
 *
 * `searchItems` is the build-time search index; it is passed in rather than resolved here so
 * this stays a plain presentational shell.
 */
export function AppShell({
  children,
  searchItems,
}: {
  children: ReactNode;
  searchItems: SearchDoc[];
}) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        {/*
          A1 — skip link: the first focusable thing in the shell, visually hidden until focused,
          so a keyboard user can jump past the sidebar and header straight to the page content.
        */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
        >
          Skip to content
        </a>
        <SiteHeader searchItems={searchItems} />
        {/*
          The gutter is `--page-px` (1rem / 1.5rem / 2rem across the breakpoints) rather than a
          `px-4 sm:px-6 lg:px-8` triple, because full-bleed sticky children need to mirror it
          exactly: `library-view.tsx` cancels it with `margin-inline: calc(var(--page-px) * -1)`.
          Keeping the gutter in one variable is what stops those two files drifting apart.
        */}
        <main id="main" className="flex-1 px-[var(--page-px)] py-6">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
        {/*
          P1-7 — persistent review entry for narrow screens. Sticky rather than fixed, so it
          occupies real space at the end of the column and cannot cover the last line of a page.
        */}
        <MobileNav />
      </SidebarInset>
    </SidebarProvider>
  );
}
