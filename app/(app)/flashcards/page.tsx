import type { Metadata } from "next";
import { Suspense } from "react";
import { FlashcardSession, type Flashcard } from "@/components/flashcards/flashcard-session";
import { getAllEntries } from "@/lib/content/load";

export const metadata: Metadata = {
  title: "Flashcards",
  description: "Test yourself on every term and on the team's practice questions.",
};

/**
 * Two kinds of card:
 *  - one automatic "term" card per entry (title → summary), so every entry is testable;
 *  - any team-written `cards: [{ q, a }]` from the entry's frontmatter.
 */
function buildDeck(): Flashcard[] {
  return getAllEntries().flatMap((entry) => {
    const openHref = entry.type === "molecule" ? `/molecules/?entry=${entry.slug}` : entry.href;
    const base = { slug: entry.slug, type: entry.type, unit: entry.unit, title: entry.title, openHref };
    return [
      { ...base, id: entry.slug, kind: "term" as const, front: entry.title, back: entry.summary },
      ...entry.cards.map((card, index) => ({
        ...base,
        id: `${entry.slug}#${index}`,
        kind: "question" as const,
        front: card.q,
        back: card.a,
      })),
    ];
  });
}

export default function FlashcardsPage() {
  const cards = buildDeck();

  return (
    <div className="space-y-6 pb-6">
      <header className="mx-auto max-w-2xl space-y-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">Flashcards</h1>
        <p className="text-muted-foreground">
          Answer in your head first, then reveal. Cards you didn’t know come back at the end.
        </p>
      </header>
      <Suspense fallback={null}>
        <FlashcardSession cards={cards} />
      </Suspense>
    </div>
  );
}
