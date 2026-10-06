"use client";

import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
// react-pdf renders selection text and link annotations as absolutely positioned
// overlays; without its own stylesheets they land in the wrong place.
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileCheck2,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Worksheet } from "@/lib/content/types";

/**
 * pdf.js parses in a worker thread. The worker file is copied verbatim into the
 * static export (`public/pdf.worker.min.mjs`), and the path is assigned once at
 * module scope — before any document can load, and never during a render.
 */
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

const MIN_SCALE = 0.5;
const MAX_SCALE = 3;
const SCALE_STEP = 0.25;

const TOOL_LINK_CLASS =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&_svg]:size-4";

/** Shown wherever a document load or a page render fails. */
function LoadFailure({
  file,
  message,
}: {
  file: string;
  message: string | null;
}) {
  return (
    <Alert variant="destructive" className="my-4">
      <AlertTriangle aria-hidden />
      <AlertTitle>This worksheet could not be displayed</AlertTitle>
      <AlertDescription>
        {message ? <p>{message}</p> : null}
        <p>
          The PDF or the pdf.js worker did not load. The file itself is fine —
          you can{" "}
          <a href={file} target="_blank" rel="noopener noreferrer">
            open it in a new tab
          </a>{" "}
          or{" "}
          <a href={file} download>
            download it
          </a>
          .
        </p>
      </AlertDescription>
    </Alert>
  );
}

/**
 * In-app PDF reader for one worksheet.
 *
 * Loaded through `next/dynamic` with `ssr: false` by its parent, so pdf.js never
 * reaches the initial bundle. With `document.answerKey` present the toolbar can
 * swap between the questions and the worked answers.
 */
export function WorksheetViewer({ worksheet }: { worksheet: Worksheet }) {
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1);
  const [fitWidth, setFitWidth] = useState(true);
  const [showAnswers, setShowAnswers] = useState(false);
  const [containerWidth, setContainerWidth] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const hasAnswerKey = Boolean(worksheet.answerKey);
  const file = showAnswers && worksheet.answerKey ? worksheet.answerKey : worksheet.file;

  // "Fit width" needs the real pixel width of the scroll container, not the viewport.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setContainerWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function zoomBy(delta: number) {
    setScale((current) => {
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, current + delta));
      // Avoid 0.7499999-style readouts from repeated floating point additions.
      return Number(next.toFixed(2));
    });
  }

  function toggleAnswers() {
    setShowAnswers((current) => !current);
    setPage(1);
    setNumPages(0);
    setError(null);
  }

  // Fit-width scales with the zoom buttons as well, so zoom keeps working in either mode.
  const pageSize = fitWidth && containerWidth ? { width: containerWidth, scale } : { scale };

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <span className="tabular px-1 text-xs text-muted-foreground">
            {page} / {numPages || "…"}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Next page"
            disabled={numPages === 0 || page >= numPages}
            onClick={() => setPage((current) => Math.min(numPages, current + 1))}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Zoom out"
            disabled={scale <= MIN_SCALE}
            onClick={() => zoomBy(-SCALE_STEP)}
          >
            <ZoomOut aria-hidden />
          </Button>
          <span className="tabular w-11 text-center text-xs text-muted-foreground">
            {Math.round(scale * 100)}%
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Zoom in"
            disabled={scale >= MAX_SCALE}
            onClick={() => zoomBy(SCALE_STEP)}
          >
            <ZoomIn aria-hidden />
          </Button>
        </div>

        <Button
          variant={fitWidth ? "secondary" : "outline"}
          size="sm"
          aria-pressed={fitWidth}
          onClick={() => setFitWidth((current) => !current)}
        >
          <Maximize2 aria-hidden />
          Fit width
        </Button>

        {hasAnswerKey ? (
          <Button
            variant={showAnswers ? "secondary" : "outline"}
            size="sm"
            aria-pressed={showAnswers}
            onClick={toggleAnswers}
          >
            <FileCheck2 aria-hidden />
            {showAnswers ? "Back to questions" : "Answer key"}
          </Button>
        ) : null}

        <div className="ml-auto flex items-center gap-1">
          <a
            href={file}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open this PDF in a new tab"
            title="Open in new tab"
            className={TOOL_LINK_CLASS}
          >
            <ExternalLink aria-hidden />
          </a>
          <a
            href={file}
            download
            aria-label="Download this PDF"
            title="Download"
            className={TOOL_LINK_CLASS}
          >
            <Download aria-hidden />
          </a>
        </div>
      </div>
      {/* P0-14 — the single scroll container: fills the remaining dialog height and scrolls. */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-muted/30 p-2"
      >
        {error ? (
          <LoadFailure file={file} message={error} />
        ) : (
          <Document
            file={file}
            // pdf.js needs these to resolve fonts and image decoders it does not embed.
            // Without `standardFontDataUrl`, PDFs that reference a non-embedded standard
            // font (e.g. plain Helvetica) parse and expose a text layer, but render a
            // completely blank canvas. The assets are copied into public/ by `sync:pdfjs`.
            options={{
              standardFontDataUrl: "/standard_fonts/",
              wasmUrl: "/wasm/",
            }}
            // Suspense would need an Error Boundary above us; the explicit
            // loading/error nodes below keep failures visible inside the dialog.
            suspense={false}
            onLoadSuccess={(document) => {
              setNumPages(document.numPages);
              setError(null);
            }}
            onLoadError={(loadError) => {
              console.error("Worksheet PDF failed to load", loadError);
              setError(loadError.message || "The document could not be loaded.");
            }}
            loading={<Skeleton className="h-[60vh] w-full" />}
            error={<LoadFailure file={file} message={error} />}
            externalLinkTarget="_blank"
            externalLinkRel="noopener noreferrer"
            className="flex flex-col items-center"
          >
            <Page
              // Remount per page so the skeleton below is shown while it renders.
              key={page}
              pageNumber={Math.min(page, numPages || 1)}
              {...pageSize}
              renderTextLayer
              renderAnnotationLayer
              loading={<Skeleton className="h-[60vh] w-full" />}
              onRenderError={(renderError) => {
                console.error("Worksheet page failed to render", renderError);
                setError(renderError.message || "The page could not be rendered.");
              }}
              className="shadow-sm"
            />
          </Document>
        )}
      </div>
    </div>
  );
}
