import fs from "node:fs";
import path from "node:path";
import { Dna } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Logo assets, resolved at build time (server component) so they cost nothing at
 * runtime. Drop files into `public/brand/` and rebuild — no code change:
 *
 *   logo.svg | logo.png | logo.webp  square mark, shown at 32px; replaces the
 *                                    DNA placeholder tile
 *   biobox-wordmark.svg              the wide "BIOBOX" wordmark shown beside the
 *                                    primary navigation
 *
 * `BrandMark` renders the square mark, `BrandLogo` the wordmark; both degrade
 * gracefully when their file is missing.
 */
const MARK_CANDIDATES = ["logo.svg", "logo.png", "logo.webp"];
const WORDMARK = "biobox-wordmark.svg";
/** Lightened twin of the wordmark for the dark sidebar; see `BrandLogo`. */
const WORDMARK_ON_DARK = "biobox-wordmark-on-dark.svg";

/** `/brand/<name>` when the file exists in `public/brand/`, else null. */
function brandAsset(name: string): string | null {
  const onDisk = path.join(process.cwd(), "public", "brand", name);
  return fs.existsSync(onDisk) ? `/brand/${name}` : null;
}

function findMark(): string | null {
  for (const file of MARK_CANDIDATES) {
    const found = brandAsset(file);
    if (found) return found;
  }
  return null;
}

export const SITE_NAME = "Biobox";

export function BrandMark({ className }: { className?: string }) {
  const logo = findMark();
  if (logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- static export, no image optimizer
      <img
        src={logo}
        alt=""
        width={32}
        height={32}
        className={cn("size-8 shrink-0 rounded-lg object-contain", className)}
      />
    );
  }
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground",
        className,
      )}
    >
      <Dna className="size-4" aria-hidden />
    </span>
  );
}

/**
 * The "BIOBOX" wordmark — the primary brand lockup for the sidebar header. A
 * fixed height keeps it crisp at any width.
 *
 * The artwork's greens are tuned for a light surface; on the dark sidebar the
 * darkest tone only reaches ~1.7:1, so a lightened twin is served under `dark:`.
 * Either file may be missing: with only one, it is used for both themes; with
 * neither, this renders nothing and the header shows the square mark alone.
 */
export function BrandLogo({ className }: { className?: string }) {
  const onLight = brandAsset(WORDMARK);
  const onDark = brandAsset(WORDMARK_ON_DARK);
  if (!onLight && !onDark) return null;
  const base = "h-6 w-auto shrink-0";
  return (
    <>
      {/*
        A7 — the wordmark ships with a real intrinsic size (3018x622, see the SVG's viewBox).
        `h-6 w-auto` alone told the browser nothing, so the sidebar reflowed once the SVG
        arrived.
      */}
      {onLight ? (
        // eslint-disable-next-line @next/next/no-img-element -- static export, no image optimizer
        <img
          src={onLight}
          alt=""
          width={3018}
          height={622}
          className={cn(base, onDark && "dark:hidden", className)}
        />
      ) : null}
      {onDark ? (
        // eslint-disable-next-line @next/next/no-img-element -- static export, no image optimizer
        <img
          src={onDark}
          alt=""
          width={3018}
          height={622}
          className={cn(base, onLight && "hidden dark:block", className)}
        />
      ) : null}
    </>
  );
}
