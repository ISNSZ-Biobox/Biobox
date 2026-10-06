import type { Metadata } from "next";
import type { ReactNode } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export const metadata: Metadata = {
  title: "FAQ",
  description:
    "How content is added, where progress is stored, and how the worksheets work.",
};

/** Questions are plain JSX so file paths and commands read as they are spelled on disk. */
const FAQ: { question: string; answer: ReactNode }[] = [
  {
    question: "How do I add my own content?",
    answer: (
      <>
        Run <code>pnpm new concept my-topic</code> (or <code>molecule</code> /{" "}
        <code>case-study</code>), fill in the file — see <code>CONTRIBUTING.md</code> — then
        run <code>pnpm validate:content</code>. It checks every frontmatter field,
        every related slug and every worksheet id, so a typo fails the build
        instead of becoming a dead link.
      </>
    ),
  },
  {
    question: "Where is my progress stored?",
    answer: (
      <>
        In this browser only, under one localStorage key. Bookmarks, recently viewed
        entries and flashcard ratings never leave the device, and clearing your site data
        resets everything. There is no account to sign into and nothing to sync.
      </>
    ),
  },
  {
    question: "Why do some entries open as a popup and others as a page?",
    answer: (
      <>
        Molecules are short reference cards — formula, key points, nothing else —
        so they open in place for quick zooming. Concepts are long-form
        explanations and get a full page where the prose can breathe.
      </>
    ),
  },
  {
    question: "Where do the worksheets come from?",
    answer: (
      <>
        They are PDFs in <code>public/worksheets</code>, described in{" "}
        <code>content/worksheets.json</code>. Add the PDF, add one manifest entry,
        and it appears in the practice library. An answer key is optional; when it
        exists, the viewer can switch between questions and answers.
      </>
    ),
  },
  {
    question: "Can I use real past papers?",
    answer: (
      <>
        Be careful. Redistributing copyrighted exam papers is a licensing problem,
        not just a grey area, and exam boards do enforce it. Prefer teacher-made,
        self-authored or officially published material — the sample worksheets here
        are written for this site and carry no exam provenance.
      </>
    ),
  },
  {
    question: "Does it work offline after the first visit?",
    answer: (
      <>
        Partly. This is a static site served as plain files, so your browser caches
        the pages, styles and PDFs you have already opened. It is not an
        offline-first PWA though — with no connection, a page you have never
        visited will still fail to load.
      </>
    ),
  },
  {
    question: "How do I change light or dark?",
    answer: (
      <>
        Use the theme toggle in the header. Until you choose, the site follows your
        operating system setting.
      </>
    ),
  },
];

export default function FaqPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          Frequently asked questions
        </h1>
        <p className="measure text-muted-foreground">
          How this library is put together, and what happens to the data you
          generate while using it.
        </p>
      </header>

      <div className="rounded-xl border border-border bg-card px-4">
        <Accordion type="single" collapsible className="w-full">
          {FAQ.map((item) => (
            <AccordionItem key={item.question} value={item.question}>
              <AccordionTrigger>{item.question}</AccordionTrigger>
              <AccordionContent>
                <div className="measure text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_code]:text-foreground">
                  {item.answer}
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </div>
  );
}
