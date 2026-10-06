import fs from "node:fs";
import path from "node:path";
import Link from "next/link";
import { AlertTriangle, FileText, Lightbulb, Info, Target } from "lucide-react";
import { cn } from "@/lib/utils";
import { getWorksheet } from "@/lib/content/load";

/**
 * Custom MDX components available to every entry body.
 * These are server components — MDX is only ever rendered on the server.
 */

const CALLOUT_STYLES = {
  note: {
    icon: Info,
    box: "border-border bg-muted/40",
    label: "text-muted-foreground",
  },
  tip: {
    icon: Lightbulb,
    box: "border-primary/30 bg-primary/5",
    label: "text-primary",
  },
  warning: {
    icon: AlertTriangle,
    box: "border-destructive/30 bg-destructive/5",
    label: "text-destructive",
  },
} as const;

export function Callout({
  variant = "note",
  title,
  children,
}: {
  variant?: keyof typeof CALLOUT_STYLES;
  title?: string;
  children: React.ReactNode;
}) {
  const style = CALLOUT_STYLES[variant] ?? CALLOUT_STYLES.note;
  const Icon = style.icon;

  return (
    <div
      className={cn(
        "my-6 rounded-lg border px-4 py-3.5 text-sm",
        style.box,
      )}
    >
      <div className="flex gap-3">
        <Icon className={cn("mt-0.5 size-4 shrink-0", style.label)} aria-hidden />
        <div className="min-w-0 flex-1">
          {title ? (
            <p className={cn("mb-1 font-medium", style.label)}>{title}</p>
          ) : null}
          <div className="text-foreground/90 [&>p]:my-2 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A single must-remember statement. Deliberately loud enough to skim. */
export function KeyPoint({ children }: { children: React.ReactNode }) {
  return (
    <div className="my-6 flex gap-3 rounded-lg border border-primary/25 bg-primary/5 px-4 py-3.5">
      <Target className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1 font-medium [&>p]:my-1 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0">
        {children}
      </div>
    </div>
  );
}

/**
 * Cross-link from an entry body to a worksheet. Resolves the manifest at build
 * time, so a stale id surfaces as a validation error rather than a dead link.
 */
export function WorksheetLink({ id }: { id: string }) {
  const worksheet = getWorksheet(id);
  if (!worksheet) return null;

  return (
    <Link
      href={`/resources/practice/?worksheet=${worksheet.id}`}
      className="my-4 flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm no-underline transition-colors hover:border-primary/40 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
    >
      <FileText className="size-4 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-foreground">{worksheet.title}</span>
        <span className="block truncate text-muted-foreground">
          {worksheet.description}
        </span>
      </span>
      <span className="shrink-0 text-xs font-medium text-primary">Open</span>
    </Link>
  );
}

/** Guard for the `public/images` directory so a typo'd path is visible, not silent. */
export function imageExists(src: string): boolean {
  const cleaned = src.replace(/^\//, "");
  return fs.existsSync(path.join(process.cwd(), "public", cleaned));
}

/* ------------------------------------------------------------------ *
 * Visual content components
 *
 * `Figure` is the only interactive one, so it lives in its own `"use client"`
 * module; the rest are server-renderable. Re-exported here so `mdx-content.tsx`
 * has one import site for the whole component map.
 * ------------------------------------------------------------------ */

export { Figure } from "./figure";
export { Section } from "./section";
export { Steps, Step } from "./steps";
export { Compare } from "./compare";
export { KeyTerms, Term } from "./key-terms";
