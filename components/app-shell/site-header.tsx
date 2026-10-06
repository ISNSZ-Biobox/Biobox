import { CommandMenu } from "@/components/app-shell/command-menu";
import { NavBreadcrumbs } from "@/components/app-shell/nav-breadcrumbs";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { SearchDoc } from "@/lib/content/types";

export function SiteHeader({ searchItems }: { searchItems: SearchDoc[] }) {
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/80 px-4 backdrop-blur">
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
