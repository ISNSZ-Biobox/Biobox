import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, CircleHelp, Mail } from "lucide-react";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = {
  title: "Contact",
  description: "How to reach the Biobox team and how the site works.",
};

/** Replace with the team's real contact address or form link. */
const CONTACT_EMAIL = "biobox-team@example.com";

const HOW_IT_WORKS = [
  "Every entry is a text file written by the Biobox team — see CONTRIBUTING.md in the project.",
  "Bookmarks, recently viewed and flashcard ratings are stored only in this browser.",
  "There is no account and no server: nothing you do here is uploaded or shared.",
];

export default function ContactPage() {
  return (
    <div className="space-y-6 pb-6">
      <PageHeader
        title="Contact"
        description="Found a mistake, or want a topic added? Let the team know."
      />

      <ul className="grid max-w-3xl gap-4 sm:grid-cols-2">
        <li>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="flex h-full items-start gap-3 rounded-xl border border-border bg-card px-4 py-4 transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            <Mail className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Email the team</span>
              <span className="mt-0.5 block text-sm break-all text-muted-foreground">{CONTACT_EMAIL}</span>
            </span>
          </a>
        </li>
        <li>
          <Link
            href="/support/faq/"
            className="flex h-full items-start gap-3 rounded-xl border border-border bg-card px-4 py-4 transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            <CircleHelp className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Help &amp; FAQ</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">
                Answers to common questions about using the site.
              </span>
            </span>
            <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      </ul>

      <section aria-labelledby="support-how" className="space-y-3">
        <h2 id="support-how" className="font-heading text-lg font-medium tracking-tight">
          How this site works
        </h2>
        <ul className="space-y-2">
          {HOW_IT_WORKS.map((line) => (
            <li key={line} className="flex items-start gap-2.5 text-sm">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span className="measure text-muted-foreground">{line}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
