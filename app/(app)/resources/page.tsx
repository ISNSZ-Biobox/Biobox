import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, ExternalLink, Newspaper, NotebookPen } from "lucide-react";
import { getWorksheets } from "@/lib/content/load";

export const metadata: Metadata = {
  title: "Resources",
  description: "Books, practice questions and articles for going beyond the library.",
};

/**
 * Edit these lists to change what students see. They are the only place
 * external resources are defined. Keep titles short and say why each is useful.
 */
const BOOKS = [
  {
    title: "Your course textbook",
    description: "Placeholder — replace with the textbook your class uses.",
    href: null,
  },
] as const satisfies readonly { title: string; description: string; href: string | null }[];

const ARTICLES = [
  {
    title: "Khan Academy — Biology",
    description: "Video walkthroughs and self-check questions for every core topic.",
    href: "https://www.khanacademy.org/science/biology",
  },
  {
    title: "BioNinja",
    description: "Concise summaries, diagrams and command-term advice for IB Biology.",
    href: "https://ib.bioninja.com.au/",
  },
  {
    title: "Amoeba Sisters (YouTube)",
    description: "Short animations that make the fiddly processes easier to picture.",
    href: "https://www.youtube.com/@AmoebaSisters",
  },
  {
    title: "International Baccalaureate",
    description: "The official subject guide, assessment dates and syllabus documents.",
    href: "https://www.ibo.org/",
  },
] as const;

const CARD =
  "flex h-full items-start gap-3 rounded-xl border border-border bg-card px-4 py-3.5 transition-colors hover:border-primary/40 hover:bg-accent/40";

function SectionHeading({ id, icon: Icon, children }: { id: string; icon: typeof BookOpen; children: string }) {
  return (
    <h2 id={id} className="flex items-center gap-2 font-heading text-lg font-medium tracking-tight">
      <Icon className="size-4 text-primary" aria-hidden />
      {children}
    </h2>
  );
}

export default function ResourcesPage() {
  const worksheetCount = getWorksheets().length;

  return (
    <div className="space-y-10">
      <header className="space-y-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">Resources</h1>
        <p className="measure text-muted-foreground">
          Material for practising and for exploring beyond the library.
        </p>
      </header>

      <section aria-labelledby="res-practice" className="space-y-3">
        <SectionHeading id="res-practice" icon={NotebookPen}>
          Practice questions
        </SectionHeading>
        <Link href="/resources/practice/" className={`${CARD} max-w-xl`}>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Worksheets</span>
            <span className="mt-0.5 block text-sm text-muted-foreground">
              {worksheetCount > 0
                ? `${worksheetCount} printable question ${worksheetCount === 1 ? "set" : "sets"}, viewable in the page, some with answer keys.`
                : "No worksheets yet."}
            </span>
          </span>
          <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Link>
      </section>

      <section aria-labelledby="res-books" className="space-y-3">
        <SectionHeading id="res-books" icon={BookOpen}>
          Books
        </SectionHeading>
        <ul className="grid gap-3 sm:grid-cols-2">
          {BOOKS.map((book) => (
            <li key={book.title}>
              <div className={CARD}>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{book.title}</span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{book.description}</span>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="res-articles" className="space-y-3">
        <SectionHeading id="res-articles" icon={Newspaper}>
          Articles and sites
        </SectionHeading>
        <ul className="grid gap-3 sm:grid-cols-2">
          {ARTICLES.map((resource) => (
            <li key={resource.href}>
              <a href={resource.href} target="_blank" rel="noopener noreferrer" className={CARD}>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 font-medium">
                    {resource.title}
                    <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="sr-only">(opens in a new tab)</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{resource.description}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
        <p className="measure text-xs text-muted-foreground">
          Edit the BOOKS and ARTICLES lists in app/(app)/resources/page.tsx to change these.
        </p>
      </section>
    </div>
  );
}
