"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Search } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { SidebarInput } from "@/components/ui/sidebar";
import { filterTree, samePath } from "@/lib/docs/tree";
import { cn } from "@/lib/utils";
import type { DocNavBranch, DocNavLeaf, DocsNav } from "@/lib/docs/types";

/** Filtering forces every group open, so a match is never hidden inside a closed one. */
const keepOpen = () => {};

/**
 * A page row.
 *
 * Deliberately unlike the app sidebar's rows — there is no leading icon and no
 * count badge, and the active state is a neutral wash plus a bar sitting on the
 * group's guide line, rather than the app's tinted pill. The two sidebars are
 * read in the same session, so they must not be mistaken for each other.
 */
function PageRow({ page, active }: { page: DocNavLeaf; active: boolean }) {
  return (
    <li>
      <Link
        href={page.href}
        title={page.summary}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative flex items-center rounded-md py-1.5 pr-2 pl-3 text-sm transition-colors",
          "focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
          active
            ? "bg-foreground/[0.06] font-medium text-foreground"
            : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground",
        )}
      >
        {active ? (
          /* Sits exactly on the parent `ul`'s left border, so the group reads as a
             spine with the current page marked on it. */
          <span aria-hidden className="absolute inset-y-1 -left-px w-0.5 rounded-full bg-primary" />
        ) : null}
        <span className="truncate">{page.title}</span>
      </Link>
    </li>
  );
}

/**
 * A group: one collapsible level, holding pages and nothing else.
 *
 * The trigger is a real `<button>` carrying `aria-expanded` / `aria-controls`
 * (supplied by Radix). Pages render indented behind a vertical guide line, and
 * because a group's children are pages there is never a second collapsible
 * level — every page sits under exactly one parent.
 */
function GroupRow({
  group,
  here,
  filtering,
}: {
  group: DocNavBranch;
  here: string;
  filtering: boolean;
}) {
  return (
    <li>
      <Collapsible
        className="group/branch"
        /* Open by default, like the reference docs: the nav is a map, and a map
           that starts folded hides the shape of the thing it describes. */
        {...(filtering ? { open: true, onOpenChange: keepOpen } : { defaultOpen: true })}
      >
        <CollapsibleTrigger
          className={cn(
            "flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 pl-1.5 text-sm font-medium",
            "text-foreground transition-colors hover:bg-foreground/[0.04]",
            "focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
          )}
        >
          <ChevronRight
            className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]/branch:rotate-90"
            aria-hidden
          />
          <span className="truncate">{group.label}</span>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <ul className="mt-0.5 ml-3 space-y-0.5 border-l border-border pl-2">
            {group.children.map((page) => (
              <PageRow key={page.slug} page={page} active={samePath(page.href, here)} />
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

/**
 * The docs sidebar: collapsible groups and a filter over them.
 *
 * Client-side for two reasons — `usePathname` for the active row, and the
 * filter's local state. The nav it renders is plain, serialisable data handed
 * down from a server component, so no page body crosses the boundary.
 *
 * The filter searches these pages only. That is intentional: the app's ⌘K
 * palette already searches the reference library, and mixing prose into that
 * list would make it slower to scan rather than faster.
 */
export function DocsSidebarNav({ nav }: { nav: DocsNav }) {
  const pathname = usePathname();
  const here = pathname;
  const [query, setQuery] = useState("");
  const needle = query.trim();

  const groups = useMemo(() => filterTree(nav, needle), [nav, needle]);
  const filtering = needle.length > 0;

  return (
    <>
      <div className="px-2 pt-3 pb-1">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <SidebarInput
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search the docs…"
            aria-label="Search the docs"
            className="pl-8"
          />
        </div>
      </div>

      {groups.length === 0 ? (
        <p className="px-4 py-2 text-sm text-muted-foreground">No pages match “{needle}”.</p>
      ) : (
        <nav aria-label="Docs" className="px-2 pb-3">
          <ul className="space-y-0.5">
            {groups.map((group) => (
              <GroupRow key={group.id} group={group} here={here} filtering={filtering} />
            ))}
          </ul>
        </nav>
      )}
    </>
  );
}
