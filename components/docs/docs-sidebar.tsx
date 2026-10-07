import Link from "next/link";
import { ArrowLeft, BookText } from "lucide-react";
import { DocsSidebarNav } from "@/components/docs/docs-sidebar-nav";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar";
import type { DocsNav } from "@/lib/docs/types";

/**
 * The docs sidebar.
 *
 * Shares the collapse mechanics with the app sidebar (`SidebarProvider` /
 * `SidebarTrigger`, and the mobile sheet) but not the look: this is a
 * documentation tree, and it has to be unmistakable at a glance from the
 * library's navigation, which a reader has open in the same session.
 *
 * Three deliberate differences from `components/app-shell/app-sidebar.tsx`:
 *
 * 1. **`collapsible="offcanvas"`** — the panel slides fully away instead of
 *    collapsing to an icon rail. A rail would have to show an icon per row, and
 *    an indented tree has no icon to show; the whole panel is the unit here.
 * 2. **A compact identity** — a small docs tile and the word "Docs", rather than
 *    the large BIOBOX wordmark the app sidebar leads with. The brand is still
 *    present, in the header's link back and in the footer.
 * 3. **Its own surface** — the wrapper below paints `bg-card`, so the tree sits
 *    on the page surface rather than on the sidebar tint the app uses.
 *
 * Point 3 is why the surface is a real element instead of a class on `<Sidebar>`:
 * the primitive paints `bg-sidebar` on its inner div, which a `className` on
 * `<Sidebar>` cannot reach, and the mobile branch portals its sheet to `body`,
 * outside any CSS scope. An element inside `<Sidebar>` is the one place that
 * covers the surface in both branches.
 */
export function DocsSidebar({ nav }: { nav: DocsNav }) {
  return (
    <Sidebar collapsible="offcanvas">
      <div className="flex h-full min-h-0 flex-col bg-card text-foreground">
        <SidebarHeader className="border-b border-border px-3 py-3">
          <Link
            href="/docs/"
            className="flex items-center gap-2 rounded-md p-1 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
              <BookText className="size-4 text-primary" aria-hidden />
            </span>
            <span className="grid min-w-0 leading-tight">
              <span className="truncate text-sm font-semibold">Docs</span>
              <span className="truncate text-xs text-muted-foreground">Biobox handbook</span>
            </span>
          </Link>
        </SidebarHeader>

        <SidebarContent>
          <DocsSidebarNav nav={nav} />
        </SidebarContent>

        <SidebarFooter className="border-t border-border">
          <Link
            href="/"
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-foreground/[0.04] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            <ArrowLeft className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">Back to Biobox</span>
          </Link>
        </SidebarFooter>
      </div>

      <SidebarRail />
    </Sidebar>
  );
}
