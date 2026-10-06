import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Layers, NotebookPen, Shuffle, Sparkles } from "lucide-react";
import { SITE_NAME } from "@/components/app-shell/brand";
import { DashboardRecent } from "@/components/dashboard/dashboard-recent";
import { DashboardSearch } from "@/components/dashboard/dashboard-search";
import { toEntrySummaries } from "@/components/dashboard/entry-summary";
import { getAllEntries, getUnits, getWorksheets } from "@/lib/content/load";

export const metadata: Metadata = {
  title: { absolute: SITE_NAME },
  description:
    "Biobox — a biology review library: search any term, review one unit at a time, run a shuffled exam sweep or test yourself with flashcards.",
};

/**
 * Task-first home. Each tile is one of the four review pathways:
 * unit review, exam sweep, flashcards, practice. Search sits above them for lookups.
 */
export default function HomePage() {
  const entries = getAllEntries();
  const summaries = toEntrySummaries(entries);
  const units = getUnits().filter((unit) => unit.count > 0);
  const hasWorksheets = getWorksheets().length > 0;

  const actions = [
    {
      href: "/units/",
      icon: Layers,
      title: "Review a unit",
      description: "Work through one topic group at a time.",
    },
    {
      href: "/all/?sort=shuffle&seed=1",
      icon: Shuffle,
      title: "Shuffle the list",
      // P2-2 — this used to read "Exam sweep", which promised a one-at-a-time pass through the
      // deck. What it actually does is shuffle the card grid, and there is no sweep mode. The
      // name now says what happens. (A real sweep would be a new feature, not a relabel.)
      description: `All ${entries.length} entries in a random order.`,
    },
    {
      href: "/flashcards/",
      icon: Sparkles,
      title: "Flashcards",
      description: "Test yourself; missed cards come back.",
    },
    ...(hasWorksheets
      ? [
          {
            href: "/resources/practice/",
            icon: NotebookPen,
            title: "Practice",
            description: "Printable worksheets with answer keys.",
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-12 pb-6">
      <section className="space-y-5 pt-2 sm:pt-6">
        <div className="space-y-2">
          <h1 className="font-heading text-3xl font-semibold tracking-tight text-pretty sm:text-4xl">
            What are you reviewing today?
          </h1>
          <p className="measure text-muted-foreground">
            Look up any term, or pick a way to review below.
          </p>
        </div>
        <DashboardSearch />
      </section>

      <section aria-labelledby="home-actions">
        <h2 id="home-actions" className="sr-only">
          Ways to review
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {actions.map(({ href, icon: Icon, title, description }) => (
            <li key={href}>
              <Link
                href={href}
                className="group flex h-full flex-col gap-3 rounded-xl border border-border bg-card p-4 transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
              >
                <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span>
                  <span className="flex items-center gap-1 font-medium">
                    {title}
                    <ArrowRight
                      className="size-3.5 text-muted-foreground opacity-0 transition-[opacity,transform] group-hover:translate-x-0.5 group-hover:opacity-100"
                      aria-hidden
                    />
                  </span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{description}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {units.length > 0 ? (
        <section aria-labelledby="home-units" className="space-y-3">
          <div className="flex items-end justify-between gap-2">
            <h2 id="home-units" className="font-heading text-lg font-medium tracking-tight">
              Units
            </h2>
            <Link
              href="/units/"
              className="inline-flex items-center gap-1 rounded-sm text-sm font-medium text-primary transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
            >
              All units
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          {/* Card gap is `gap-4` and the widest step is 4 columns: at 6 columns each cell was
              ~176px, which truncated the longest unit label ("Molecular Biology"). */}
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
            {units.map((unit) => (
              <li key={unit.id}>
                <Link
                  href={unit.href}
                  className="flex h-full flex-col rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                >
                  <span className="font-medium">{unit.label}</span>
                  <span className="tabular text-xs text-muted-foreground">
                    {unit.count} {unit.count === 1 ? "entry" : "entries"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <DashboardRecent entries={summaries} />
    </div>
  );
}
