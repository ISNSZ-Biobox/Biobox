import type { Metadata } from "next";
import { Suspense } from "react";
import { FlashcardSession, type Flashcard } from "@/components/flashcards/flashcard-session";
import { getAllEntries } from "@/lib/content/load";
import { PageHeader } from "@/components/app-shell/page-header";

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
      <PageHeader
        width="narrow"
        title="Flashcards"
        description="Answer in your head first, then reveal. Cards you didn’t know come back at the end."
      />
      <Suspense fallback={null}>
        <FlashcardSession cards={cards} />
      </Suspense>
    </div>
  );
}
