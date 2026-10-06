import { CommandMenu } from "@/components/app-shell/command-menu";
import { NavBreadcrumbs } from "@/components/app-shell/nav-breadcrumbs";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { SearchDoc } from "@/lib/content/types";

/*
  `--header-h` is the single source for the sticky header's height: the browse filter bar and
  the entry table of contents both offset themselves from the same variable.
*/
export function SiteHeader({ searchItems }: { searchItems: SearchDoc[] }) {
  return (
    <header className="sticky top-0 z-30 flex h-[var(--header-h)] shrink-0 items-center gap-2 border-b border-border bg-background/80 px-[var(--page-px)] backdrop-blur">
      <SidebarTrigger aria-label="Toggle sidebar" className="-ml-1" />
      {/*
        P1-8 — the full breadcrumb is `md:` and up, so below 768px there was no "where am I, and
        what is the level above" cue anywhere in the chrome. The same trail is rendered as a
        single compact line for the narrow case. Both variants read the same `SECTION_LABELS`
        map, so they cannot disagree about what a segment is called.
      */}
      <div className="hidden min-w-0 flex-1 md:flex">
        <NavBreadcrumbs />
      </div>
      <div className="min-w-0 flex-1 md:hidden">
        <NavBreadcrumbs variant="compact" />
      </div>
      <div className="ml-auto flex items-center gap-2 md:ml-0">
        <CommandMenu items={searchItems} />
        <ThemeToggle />
      </div>
    </header>
  );
}
