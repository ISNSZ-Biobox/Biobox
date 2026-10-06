import { CommandMenu } from "@/components/app-shell/command-menu";
import { NavBreadcrumbs } from "@/components/app-shell/nav-breadcrumbs";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { SearchDoc } from "@/lib/content/types";

export function SiteHeader({ searchItems }: { searchItems: SearchDoc[] }) {
  return (
    /*
      `--header-h` is the single source for the sticky header's height: the browse filter bar
      and the entry table of contents both offset themselves from the same variable.
    */
    <header className="sticky top-0 z-30 flex h-[var(--header-h)] shrink-0 items-center gap-2 border-b border-border bg-background/80 px-[var(--page-px)] backdrop-blur">
      <SidebarTrigger aria-label="Toggle sidebar" className="-ml-1" />
      <div className="hidden min-w-0 flex-1 md:flex">
        <NavBreadcrumbs />
      </div>
      <div className="ml-auto flex items-center gap-2 md:ml-0">
        <CommandMenu items={searchItems} />
        <ThemeToggle />
      </div>
    </header>
  );
}
