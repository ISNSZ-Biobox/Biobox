import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The single page header for every route inside the app shell.
 *
 * Replaces twelve hand-written `h1` + description pairs that had drifted into three
 * different layouts and two different spacings (`pb-4`, `space-y-2`, and one flex variant
 * with a trailing action). Now the title size, the heading font, the title/description
 * spacing and the description measure are decided in one place.
 *
 * Two things this deliberately fixes:
 *
 * - **Heading font.** Half the `h1`s carried `font-heading` and half did not. That was
 *   invisible while `--font-heading` resolved to `--font-sans`, and would have split the app
 *   in two the day the heading face became a separate family.
 * - **Description size.** Page intros were split between `text-sm` and the base size; they
 *   are all base size here, so an intro reads at the same size as the prose it introduces.
 *
 * The header itself carries no bottom margin: the page root's own section gap spaces it from
 * whatever follows (see the spacing rhythm in `UI-UX-OPTIMIZATION.md`, P1-2).
 */
export function PageHeader({
  title,
  description,
  actions,
  width = "wide",
  className,
}: {
  title: string;
  description?: ReactNode;
  /** Trailing action, e.g. "Flashcards for this unit"; sits beside the title from `sm` up. */
  actions?: ReactNode;
  /** `narrow` caps the header at a reading measure — used by the single-column pages. */
  width?: "wide" | "narrow";
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between",
        width === "narrow" && "mx-auto max-w-2xl",
        className,
      )}
    >
      <div className="space-y-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-pretty sm:text-3xl">
          {title}
        </h1>
        {description ? (
          <p className="measure text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}
