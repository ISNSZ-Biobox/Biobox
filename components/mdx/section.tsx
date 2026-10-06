import type { ReactNode } from "react";
import { slugifyHeading } from "@/lib/slug";

/**
 * `<Section name="Overview">…</Section>` — the required body skeleton of an entry.
 *
 * The heading is rendered here rather than as a Markdown `##`, so the id has to be
 * produced by hand. It uses the same slugger `rehype-slug` uses (via `lib/slug.ts`),
 * so `entry-detail`'s on-page table of contents resolves against it exactly.
 */
export function Section({
  name,
  children,
}: {
  name: string;
  children?: ReactNode;
}) {
  const id = slugifyHeading(name);

  return (
    <section aria-labelledby={id} className="mt-10 first:mt-0">
      <h2
        id={id}
        className="mb-3 scroll-m-20 text-xl font-semibold tracking-tight"
      >
        {name}
      </h2>
      {children}
    </section>
  );
}
