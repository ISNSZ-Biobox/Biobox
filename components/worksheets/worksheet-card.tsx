import Link from "next/link";
import { Download, ExternalLink, FileText } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { TagChip } from "@/components/library/entry-badges";
import type { Worksheet } from "@/lib/content/types";

const ACTION_CLASS =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&_svg]:size-3.5";

/**
 * One worksheet in the practice library.
 *
 * The card as a whole opens the in-app viewer. That is done with a stretched link
 * over the card rather than a click handler: one tab stop, no nested anchors, and
 * the two icon actions sit above it on their own layer.
 */
export function WorksheetCard({ worksheet }: { worksheet: Worksheet }) {
  const openInViewer = `/resources/practice/?worksheet=${worksheet.id}`;

  return (
    <Card className="relative h-full gap-3 transition-colors hover:ring-primary/30 focus-within:ring-primary/40">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <h3 className="flex min-w-0 items-start gap-2 font-heading text-base leading-snug font-medium">
            <FileText className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0">{worksheet.title}</span>
          </h3>
          <div className="relative z-10 flex shrink-0 items-center gap-0.5">
            <a
              href={worksheet.file}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${worksheet.title} in a new tab`}
              title="Open in new tab"
              className={ACTION_CLASS}
            >
              <ExternalLink aria-hidden />
            </a>
            <a
              href={worksheet.file}
              download
              aria-label={`Download ${worksheet.title} as a PDF`}
              title="Download"
              className={ACTION_CLASS}
            >
              <Download aria-hidden />
            </a>
          </div>
        </div>
      </CardHeader>

      <CardContent className="mt-auto space-y-2">
        <CardDescription>{worksheet.description}</CardDescription>
        {worksheet.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {worksheet.tags.map((tag) => (
              <TagChip key={tag} label={tag} />
            ))}
          </div>
        ) : null}
        {worksheet.source ? (
          <p className="text-xs text-muted-foreground">Source: {worksheet.source}</p>
        ) : null}
      </CardContent>

      <CardFooter className="justify-between gap-2">
        <span className="text-xs font-medium text-primary">Open in viewer</span>
        {worksheet.answerKey ? (
          <span className="text-xs text-muted-foreground">Answer key included</span>
        ) : null}
      </CardFooter>

      <Link
        href={openInViewer}
        className="absolute inset-0 z-0 rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="sr-only">{`Open ${worksheet.title} in the viewer`}</span>
      </Link>
    </Card>
  );
}
