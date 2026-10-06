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
 * Render a plain molecular formula with its stoichiometric numbers as real subscripts:
 * `C10H16N5O13P3` → C₁₀H₁₆N₅O₁₃P₃, and `CuSO4·5H2O` → CuSO₄·5H₂O.
 *
 * A digit run is a subscript only when it follows an atom or a closing bracket, which is
 * what keeps a leading coefficient (`5H2O`) on the baseline. Charges, isotopes and
 * state symbols are not modelled — content writes plain formulas such as the above.
 */
function FormulaValue({ formula }: { formula: string }) {
  const runs = formula.match(/\d+|\D+/g) ?? [];

  return (
    <>
      {runs.map((run, index) =>
        /^\d+$/.test(run) && /[A-Za-z)\]]$/.test(runs[index - 1] ?? "") ? (
          // Tailwind's preflight gives `sub` `line-height: 0`, so a subscript cannot
          // stretch the row it sits in.
          <sub key={index}>{run}</sub>
        ) : (
          <span key={index}>{run}</span>
        ),
      )}
    </>
  );
}

/**
 * The formula for a single-entry view, set out the way a student expects to find it in a
 * reference table: a "Chemical formula" label in one cell, the formula in the next.
 *
 * It replaces the compact chip on these views because the formula is read once, in full,
 * and needs real chemical notation (subscripts) to be read correctly. Grid cards keep
 * `FormulaBadge` — across many cards the formula has to be scannable at a glance, and
 * subscripts at 11px are not.
 */
export function FormulaStatement({
  formula,
  className,
}: {
  formula: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-stretch overflow-hidden rounded-md border border-border text-sm",
        className,
      )}
    >
      <span className="flex shrink-0 items-center bg-muted/40 px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
        Chemical formula
      </span>
      <span className="flex min-w-0 flex-1 items-center border-l border-border px-3 py-1.5 font-mono font-medium text-foreground">
        <FormulaValue formula={formula} />
      </span>
    </div>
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
