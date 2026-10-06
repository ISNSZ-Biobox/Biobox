"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Layers, NotebookPen, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Persistent review entry point for narrow screens (P1-7).
 *
 * On a phone the only navigation was the header's hamburger, which opens the full sidebar —
 * so reaching Flashcards took two taps and a scan of a dozen rows. Review is the high-frequency,
 * short-session action ("five cards while waiting"), so it gets a first-class entry instead.
 *
 * Kept to four destinations on purpose: this is a shortcut into the review loop, not a copy of
 * the sidebar. Everything else stays in the slide-out menu, which is still the full map.
 *
 * Shown below `md` only — from `md` up the sidebar is permanently visible and this would be
 * redundant. `env(safe-area-inset-bottom)` keeps it clear of the iOS home indicator.
 */
const ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/all/", label: "All entries", icon: Layers },
  { href: "/flashcards/", label: "Flashcards", icon: Sparkles },
  { href: "/resources/practice/", label: "Practice", icon: NotebookPen },
] as const;

/** `/molecules` and `/molecules/` must compare equal (`trailingSlash: true`). */
function normalize(path: string) {
  return path.replace(/\/+$/, "") || "/";
}

export function MobileNav() {
  const pathname = usePathname();
  const here = normalize(pathname);

  return (
    <nav
      aria-label="Primary"
      className="sticky bottom-0 z-30 flex shrink-0 border-t border-border bg-background/90 backdrop-blur md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="flex w-full">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const target = normalize(href);
          const isActive =
            target === "/" ? here === "/" : here === target || here.startsWith(`${target}/`);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-2 text-micro font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                  isActive ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className={cn("size-5", isActive && "text-primary")} aria-hidden />
                <span className="truncate">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
