import { Atom, FlaskConical, Leaf } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EntryType } from "@/lib/content/types";

/**
 * Shared, server-safe entry type badges.
 *
 * Each accent comes from a theme token defined in app/globals.css for both light
 * and dark: `--molecule`, `--concept` and `--case`.
 */
const TYPE_META = {
  molecule: {
    label: "Molecule",
    icon: Atom,
    className: "border-molecule/30 bg-molecule/10 text-molecule",
  },
  concept: {
    label: "Concept",
    icon: FlaskConical,
    className: "border-concept/30 bg-concept/10 text-concept",
  },
  "case-study": {
    label: "Case study",
    icon: Leaf,
    className: "border-case/30 bg-case/10 text-case",
  },
} as const satisfies Record<
  EntryType,
  { label: string; icon: typeof Atom; className: string }
>;

export function EntryTypeBadge({
  type,
  className,
}: {
  type: EntryType;
  className?: string;
}) {
  const meta = TYPE_META[type];
  const Icon = meta.icon;

  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-4xl border px-2 text-xs font-medium",
        meta.className,
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {meta.label}
    </span>
  );
}

/** Monospace formula chip, molecules only. */
export function FormulaBadge({
  formula,
  className,
}: {
  formula: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded border border-border bg-muted px-1.5 font-mono text-[11px] text-muted-foreground",
        className,
      )}
    >
      {formula}
    </span>
  );
}

/**
 * The formula written out as a labelled line for an entry's introduction, instead of
 * the compact chip: on a single-entry view the formula is read once, in full, right
 * under the name, so it gets a label and real type rather than a muted micro-chip.
 * Grid cards keep `FormulaBadge` — there the formula has to be scannable at a glance
 * across many cards, which a sentence cannot do.
 */
export function FormulaStatement({
  formula,
  className,
}: {
  formula: string;
  className?: string;
}) {
  return (
    <p className={cn("flex flex-wrap items-baseline gap-x-2 gap-y-0.5", className)}>
      <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Formula
      </span>
      <span className="font-mono text-sm font-medium text-foreground">{formula}</span>
    </p>
  );
}

/** Small outlined tag chip used on cards and filter bars. */
export function TagChip({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-4xl border border-border px-2 text-[11px] text-muted-foreground",
        className,
      )}
    >
      {label}
    </span>
  );
}
