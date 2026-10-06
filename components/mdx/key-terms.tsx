import type { ReactNode } from "react";
import Link from "next/link";
import { getEntry } from "@/lib/content/load";

/**
 * `<KeyTerms>` / `<Term>` — a two-column definition list.
 *
 * A `<div>` may legally group a `<dt>`/`<dd>` pair inside a `<dl>`, which is what
 * makes the grid layout possible without breaking the list semantics.
 *
 * `<Term>` is a server component so that `slug="osmosis"` can be resolved to a
 * real entry link at render time (`getEntry` reads the content directory).
 */

export function KeyTerms({ children }: { children: ReactNode }) {
  return (
    <dl className="my-6 grid gap-x-6 gap-y-4 sm:grid-cols-2">{children}</dl>
  );
}

export function Term({
  name,
  href,
  slug,
  children,
}: {
  /** The term itself. */
  name: string;
  /** Explicit link target. Ignored when `slug` resolves. */
  href?: string;
  /** Slug of an entry to link to, e.g. `slug="diffusion"`. */
  slug?: string;
  /** The definition. */
  children: ReactNode;
}) {
  const entry = slug ? getEntry(slug) : undefined;
  const target = entry?.href ?? href;

  return (
    <div className="border-t border-border pt-3">
      <dt className="font-medium">
        {target ? (
          /* A12 — thicken the underline on hover instead of fading the link to 80%. */
          <Link
            href={target}
            className="rounded-sm text-primary underline underline-offset-4 transition-[text-decoration-thickness] hover:decoration-2 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            {name}
          </Link>
        ) : (
          name
        )}
      </dt>
      <dd className="mt-1 text-sm leading-6 text-muted-foreground">{children}</dd>
    </div>
  );
}
