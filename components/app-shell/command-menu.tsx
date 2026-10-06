"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import type { SearchDoc } from "@/lib/content/types";

const GROUP_LABELS = {
  molecule: "Molecules",
  concept: "Concepts",
  "case-study": "Case studies",
  worksheet: "Worksheets",
} as const;

const KINDS = ["molecule", "concept", "case-study", "worksheet"] as const;

/** Enough to scan without turning the palette into a scroll marathon. */
const PER_GROUP = 8;

export function CommandMenu({ items }: { items: SearchDoc[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((previous) => !previous);
        return;
      }
      // Bare "/" is a familiar shortcut. It opens the palette — the same panel as ⌘K — rather
      // than focusing a search box, because not every page has one (the home page does, /units/
      // does not), and a shortcut whose meaning changes per route is worse than a consistent one.
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target?.isContentEditable ||
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT"
      ) {
        return;
      }
      event.preventDefault();
      setOpen(true);
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Filtering is ours, not cmdk's: the haystack is precomputed at build time.
  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = needle
      ? items.filter((item) => item.haystack.includes(needle))
      : items;

    return KINDS.map((kind) => {
      const found = matches.filter((item) => item.kind === kind);
      return {
        kind,
        label: GROUP_LABELS[kind],
        visible: found.slice(0, PER_GROUP),
        hidden: found.length - Math.min(found.length, PER_GROUP),
      };
    });
  }, [items, query]);

  const openDialog = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  };

  const go = (href: string) => {
    openDialog(false);
    router.push(href);
  };

  const trimmed = query.trim();

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        aria-label="Search molecules, concepts and worksheets"
        className="w-8 justify-center px-0 sm:w-64 sm:justify-start sm:px-2.5"
      >
        <Search className="text-muted-foreground" aria-hidden />
        <span className="hidden truncate text-muted-foreground sm:inline">
          Search molecules, concepts, worksheets…
        </span>
        {/* Non-breaking space between the two characters of the shortcut: it is one token and
            must not be split across lines. */}
        <kbd className="ml-auto hidden rounded border border-border bg-muted px-1.5 font-sans text-micro font-medium text-muted-foreground md:inline-flex">
          ⌘&nbsp;K
        </kbd>
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={openDialog}
        title="Search the library"
        description="Search molecules, concepts and worksheets"
        className="sm:max-w-xl"
      >
        {/* This preset's CommandDialog is only a Dialog shell: cmdk still needs
            its own root, and local filtering means `shouldFilter` stays off. */}
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search molecules, concepts, worksheets…"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList className="max-h-[50vh]!">
            <CommandEmpty>
              {trimmed
                ? `No matches for “${trimmed}”.`
                : "Nothing to search yet."}
            </CommandEmpty>
            {/* cmdk keeps every group mounted when `shouldFilter` is off, so an
                unmatched group would otherwise render a heading over nothing. */}
            {groups.map((group) =>
              group.visible.length === 0 ? null : (
                <CommandGroup key={group.kind} heading={group.label}>
                  {group.visible.map((item) => (
                    <CommandItem
                      key={`${group.kind}:${item.id}`}
                      value={`${group.kind}:${item.id}`}
                      onSelect={() => go(item.href)}
                    >
                      <span className="truncate">{item.title}</span>
                      {group.kind === "worksheet" ? (
                        <CommandShortcut>PDF</CommandShortcut>
                      ) : null}
                    </CommandItem>
                  ))}
                  {group.hidden > 0 ? (
                    <div className="px-2 py-1.5 text-xs text-muted-foreground">
                      …and {group.hidden} more
                    </div>
                  ) : null}
                </CommandGroup>
              ),
            )}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
