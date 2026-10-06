"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowUpRight, Check, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EntryTypeBadge } from "@/components/library/entry-badges";
import { UNITS } from "@/content/taxonomy";
import { rateCard, useProgress } from "@/lib/progress";
import { cn } from "@/lib/utils";
import type { EntryType } from "@/lib/content/types";

export type Flashcard = {
  /** `slug` for the auto card, `slug#n` for a team-written Q&A card. */
  id: string;
  slug: string;
  type: EntryType;
  unit: string;
  kind: "term" | "question";
  front: string;
  back: string;
  title: string;
  /** Molecules open as a popup in the library; everything else has a page. */
  openHref: string;
};

const MODES = [
  { value: "all", label: "All cards" },
  { value: "term", label: "Terms" },
  { value: "question", label: "Questions" },
] as const;

type Mode = (typeof MODES)[number]["value"];

function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const PILL =
  "rounded-full border px-3 py-1 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none";
const pill = (active: boolean) =>
  cn(
    PILL,
    active
      ? "border-primary/40 bg-primary/10 font-medium text-primary"
      : "border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground",
  );

/**
 * One review session. The deck is filtered by `?unit=` and `?mode=` (URL state, so
 * "Flashcards for this unit" links work), shuffled once per session, and every card
 * marked "Didn't know" is queued again at the end until the student knows it.
 */
export function FlashcardSession({ cards }: { cards: Flashcard[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const progress = useProgress();

  const unit = params.get("unit") ?? "";
  const modeParam = params.get("mode");
  const mode: Mode = modeParam === "term" || modeParam === "question" ? modeParam : "all";
  const bookmarkedOnly = params.get("saved") === "1";

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    const q = next.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  const usedUnits = useMemo(
    () => UNITS.filter((u) => cards.some((c) => c.unit === u.id)),
    [cards],
  );

  const deck = useMemo(
    () =>
      cards.filter(
        (c) =>
          (!unit || c.unit === unit) &&
          (mode === "all" || c.kind === mode) &&
          (!bookmarkedOnly || progress.bookmarked.includes(c.slug)),
      ),
    [bookmarkedOnly, cards, mode, progress.bookmarked, unit],
  );

  const deckKey = deck.map((c) => c.id).join("|");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Deck filters */}
      <div className="space-y-3">
        <div role="group" aria-label="Unit" className="flex flex-wrap gap-1.5">
          <button type="button" aria-pressed={!unit} onClick={() => setParam("unit", null)} className={pill(!unit)}>
            All units
          </button>
          {usedUnits.map((u) => (
            <button
              key={u.id}
              type="button"
              aria-pressed={unit === u.id}
              onClick={() => setParam("unit", u.id)}
              className={pill(unit === u.id)}
            >
              {u.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label="Card type" className="flex flex-wrap gap-1.5">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={mode === m.value}
                onClick={() => setParam("mode", m.value === "all" ? null : m.value)}
                className={pill(mode === m.value)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <span className="mx-1 h-4 w-px bg-border" aria-hidden />
          <button
            type="button"
            aria-pressed={bookmarkedOnly}
            onClick={() => setParam("saved", bookmarkedOnly ? null : "1")}
            className={pill(bookmarkedOnly)}
          >
            Bookmarked only
          </button>
        </div>
      </div>

      {/* Keyed: a different deck remounts the session, which reshuffles and resets it. */}
      <Deck key={deckKey} deck={deck} bookmarkedOnly={bookmarkedOnly} />
    </div>
  );
}

function Deck({ deck, bookmarkedOnly }: { deck: Flashcard[]; bookmarkedOnly: boolean }) {
  const [queue, setQueue] = useState<Flashcard[]>(() => shuffle(deck));
  const [position, setPosition] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [stats, setStats] = useState({ known: 0, again: 0 });

  const restart = useCallback(() => {
    setQueue(shuffle(deck));
    setPosition(0);
    setFlipped(false);
    setStats({ known: 0, again: 0 });
  }, [deck]);

  const card = queue[position];
  const done = queue.length > 0 && position >= queue.length;

  const rate = useCallback(
    (known: boolean) => {
      if (!card || !flipped) return;
      rateCard(card.id, known);
      setStats((s) => (known ? { ...s, known: s.known + 1 } : { ...s, again: s.again + 1 }));
      if (!known) setQueue((q) => [...q, card]);
      setPosition((p) => p + 1);
      setFlipped(false);
    },
    [card, flipped],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.key === " " || event.key === "Enter") {
        if (target?.tagName === "BUTTON" || target?.tagName === "A") return;
        event.preventDefault();
        setFlipped((f) => !f);
      } else if (event.key === "1") rate(false);
      else if (event.key === "2") rate(true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rate]);

  const remaining = Math.max(queue.length - position, 0);
  const progressPct = queue.length ? Math.round((position / queue.length) * 100) : 0;

  return (
    <>
      {deck.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <p className="font-medium">No cards match</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {bookmarkedOnly
              ? "Bookmark some entries first, or turn off “Bookmarked only”."
              : "Try another unit or card type."}
          </p>
        </div>
      ) : done ? (
        <div className="rounded-xl border border-border bg-card px-6 py-12 text-center">
          <p className="font-heading text-xl font-semibold tracking-tight">Deck complete</p>
          <p className="tabular mt-2 text-sm text-muted-foreground">
            {stats.known} known · {stats.again} repeated
          </p>
          <Button className="mt-6" onClick={restart}>
            <RotateCcw className="size-4" aria-hidden />
            Start again
          </Button>
        </div>
      ) : card ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span className="tabular" aria-live="polite">
              Card {position + 1} of {queue.length} · {remaining} left
            </span>
            <button type="button" onClick={restart} className="inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none">
              <RotateCcw className="size-3.5" aria-hidden />
              Restart
            </button>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
            {/* `scaleX` rather than `width`: only transform can be composited, so the bar no
                longer animates a layout property on every card change. */}
            <div
              className="h-full origin-left rounded-full bg-primary transition-transform duration-200"
              style={{ transform: `scaleX(${progressPct / 100})` }}
            />
          </div>

          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? "Show the question side" : "Reveal the answer"}
            className="flex min-h-72 w-full flex-col rounded-2xl border border-border bg-card p-6 text-left shadow-sm transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none sm:p-8"
          >
            <span className="flex items-center gap-2">
              <EntryTypeBadge type={card.type} />
              <span className="text-xs text-muted-foreground">
                {card.kind === "term" ? "Define this term" : "Question"}
              </span>
            </span>

            <span className="flex flex-1 flex-col justify-center py-6">
              <span className="font-heading text-2xl leading-snug font-semibold tracking-tight sm:text-3xl">
                {card.front}
              </span>
              {flipped ? (
                /*
                  A functional transition, not decoration: it marks the state change between
                  "I thought of my answer" and "here is the answer", which is the core action of
                  the whole app. It stays a one-shot entrance (no 3D flip). The global
                  `prefers-reduced-motion` rule collapses its duration, so nothing is lost there.
                */
                <span className="mt-5 animate-in border-t border-border pt-5 text-base leading-7 text-foreground/90 fade-in slide-in-from-top-1 duration-200">
                  {card.back}
                </span>
              ) : null}
            </span>

            <span className="text-xs text-muted-foreground">
              {flipped ? "Did you know it?" : "Think of your answer, then tap or press Space"}
            </span>
          </button>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Link
              href={card.openHref}
              className="inline-flex items-center gap-1 rounded-sm text-sm text-muted-foreground transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
            >
              Open “{card.title}”
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Button variant="outline" disabled={!flipped} onClick={() => rate(false)}>
                <X className="size-4" aria-hidden />
                Didn’t know
                <kbd className="ml-1 hidden text-micro text-muted-foreground sm:inline">1</kbd>
              </Button>
              <Button disabled={!flipped} onClick={() => rate(true)}>
                <Check className="size-4" aria-hidden />
                Knew it
                <kbd className="ml-1 hidden text-micro opacity-70 sm:inline">2</kbd>
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
