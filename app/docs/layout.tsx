import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DocsShell } from "@/components/docs/docs-shell";
import { getDocsNav } from "@/lib/docs/load";

/**
 * The `/docs/*` layout.
 *
 * Sits outside the `(app)` route group, so it inherits only `app/layout.tsx`
 * (theme provider, tooltip provider, fonts) and none of the library chrome —
 * see the note in `components/docs/docs-shell.tsx` for why the docs are a
 * standalone surface.
 *
 * The nav is read from the filesystem here, once per build, and handed to the
 * shell: `DocsShell` and everything under it stay presentational.
 */

export const metadata: Metadata = {
  title: {
    default: "Docs",
    template: "%s · Biobox docs",
  },
  description:
    "How to browse the Biobox library, revise with flashcards and worksheets, and author new entries.",
};

export default function DocsLayout({ children }: { children: ReactNode }) {
  return <DocsShell nav={getDocsNav()}>{children}</DocsShell>;
}
