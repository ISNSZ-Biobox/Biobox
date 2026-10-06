"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * `<Figure>` — the only interactive MDX component.
 *
 * The image itself is a real button, so the enlargement is keyboard reachable and
 * announced ("Enlarge figure: …"). Radix `Dialog` traps focus and closes on Esc.
 * Everything else in `components/mdx` stays server-renderable.
 */
export function Figure({
  src,
  alt,
  caption,
  credit,
  width,
  height,
}: {
  src: string;
  alt: string;
  caption?: string;
  credit?: string;
  width?: number;
  height?: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <figure className="my-8">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Enlarge figure: ${alt}`}
        className="mx-auto block w-full max-w-2xl cursor-zoom-in rounded-lg focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          width={width}
          height={height}
          loading="lazy"
          className="w-full max-w-full rounded-lg border border-border bg-card"
        />
      </button>

      {caption || credit ? (
        <figcaption className="mx-auto mt-2 max-w-2xl text-center text-sm text-muted-foreground">
          {caption}
          {credit ? (
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Source: {credit}
            </span>
          ) : null}
        </figcaption>
      ) : null}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogTitle className="sr-only">{alt}</DialogTitle>
          <DialogDescription className="text-center">
            {caption ?? alt}
          </DialogDescription>
          {/* A5 — the dialog copy receives the same intrinsic box as the inline image above. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            width={width}
            height={height}
            className="max-h-[70vh] w-full rounded-lg border border-border bg-card object-contain"
          />
          {credit ? (
            <p className="text-center text-xs text-muted-foreground">Source: {credit}</p>
          ) : null}
        </DialogContent>
      </Dialog>
    </figure>
  );
}
