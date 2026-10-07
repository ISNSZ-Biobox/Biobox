import type { ReactNode } from "react";
import { DocsHeader } from "@/components/docs/docs-header";
import { DocsSidebar } from "@/components/docs/docs-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import type { DocsNav } from "@/lib/docs/types";

/**
 * The chrome for every `/docs/*` route.
 *
 * The docs are a standalone surface rather than a page inside the app shell:
 * the reference layout is a docs site with its own navigation, and nesting that
 * inside the library's sidebar would either show two sidebars or force the
 * library's taxonomy onto prose. So this mirrors `app-shell.tsx` — skip link,
 * `--page-px` gutter, sticky header — and swaps the sidebar and header for the
 * docs ones. The app links back the other way, from the "Docs" row in its
 * footer and the "Back to Biobox" link in this footer.
 *
 * `nav` is resolved on the server from the filesystem and passed down, so this
 * stays a plain presentational shell.
 */
export function DocsShell({ nav, children }: { nav: DocsNav; children: ReactNode }) {
  return (
    <SidebarProvider>
      <DocsSidebar nav={nav} />
      <SidebarInset>
        {/* Same skip link as the app shell: the first focusable thing in the page. */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
        >
          Skip to content
        </a>
        <DocsHeader nav={nav} />
        <main id="main" className="flex-1 px-[var(--page-px)] py-6">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
