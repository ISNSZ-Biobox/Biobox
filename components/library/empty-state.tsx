import type { LucideIcon } from "lucide-react";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Centred muted block for "no results" (and for an empty library).
 *
 * `onClear` is optional so a server component can render the same block without
 * handing a function across the client boundary.
 *
 * `icon` defaults to `SearchX` because this began as a search-only empty state, but it is also
 * used for "the library is empty", where a failed-search icon says the wrong thing. Callers in
 * that case pass a neutral icon.
 */
export function EmptyState({
  title,
  message,
  onClear,
  icon: Icon = SearchX,
  className,
}: {
  title: string;
  message: string;
  onClear?: () => void;
  /** Defaults to `SearchX`; pass something neutral for non-search empty states. */
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed border-border px-6 py-14 text-center",
        className,
      )}
    >
      <Icon className="size-6 text-muted-foreground" aria-hidden />
      <h2 className="mt-3 text-sm font-semibold text-pretty">{title}</h2>
      <p className="measure mt-1 text-sm text-muted-foreground">{message}</p>
      {onClear ? (
        <Button variant="outline" size="sm" className="mt-4" onClick={onClear}>
          Clear filters
        </Button>
      ) : null}
    </div>
  );
}
