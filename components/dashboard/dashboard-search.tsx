"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * The dashboard's primary action.
 *
 * Searching happens on the library page, so this component only carries the query
 * there. It is a real form, which means Enter submits and no JavaScript is needed
 * to reach the same result by typing the URL.
 */
export function DashboardSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    // `trailingSlash: true` — the path keeps its trailing slash before the query string.
    router.push(trimmed ? `/all/?q=${encodeURIComponent(trimmed)}` : "/all/");
  }

  return (
    <form role="search" onSubmit={handleSubmit} className="relative w-full max-w-2xl">
      <label htmlFor="dashboard-search" className="sr-only">
        Search the library
      </label>
      <Search
        className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        id="dashboard-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search a term — e.g. osmosis, ATP, eutrophication"
        enterKeyHint="search"
        autoComplete="off"
        className="h-12 rounded-4xl bg-card pr-24 pl-11 text-base shadow-sm focus-visible:border-primary md:text-base"
      />
      <Button
        type="submit"
        size="lg"
        className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-4xl"
      >
        Search
      </Button>
    </form>
  );
}
