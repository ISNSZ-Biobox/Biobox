"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookText } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { findTrail, normalizePath } from "@/lib/docs/tree";
import type { DocsNav } from "@/lib/docs/types";

/**
 * The docs top bar: the sidebar toggle, the section the current page belongs to,
 * and the theme control.
 *
 * The "where am I" cue is the *outermost branch* rather than the page title,
 * which is the pattern the reference docs use: their bar shows the section
 * ("Plans & Pricing") while the article below shows the page ("Usage Limits").
 * Repeating the page title here would spend the one line of chrome available on
 * something already on screen.
 *
 * The label is resolved by walking the nav the server passed down, so the header
 * and the sidebar cannot disagree about which branch a page is in, however deeply
 * it is nested.
 *
 * `--header-h` is the same variable the app header uses, which is what the sticky
 * table of contents offsets itself from.
 */
export function DocsHeader({ nav }: { nav: DocsNav }) {
  const pathname = usePathname();
  const here = normalizePath(pathname);

  const found = findTrail(nav, here);
  const section = found?.branch.label ?? "Docs";

  return (
    <header className="sticky top-0 z-30 flex h-[var(--header-h)] shrink-0 items-center gap-2 border-b border-border bg-background/80 px-[var(--page-px)] backdrop-blur">
      <SidebarTrigger aria-label="Toggle docs sidebar" className="-ml-1" />
      <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
        <BookText className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="truncate">{section}</span>
      </span>
      <div className="ml-auto flex items-center gap-2">
        <Link
          href="/"
          className="hidden rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none sm:inline"
        >
          Biobox
        </Link>
        <ThemeToggle />
      </div>
    </header>
  );
}
