import fs from "node:fs";
import path from "node:path";
import { Dna } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Logo slot. Drop a file into `public/brand/` and rebuild — no code change:
 *   logo.svg | logo.png | logo.webp   (square mark, shown at 32px)
 * Until then a "Biobox" mark with a DNA icon is rendered.
 *
 * Resolved at build time (server component), so it costs nothing at runtime.
 */
const CANDIDATES = ["logo.svg", "logo.png", "logo.webp"];

function findLogo(): string | null {
  for (const file of CANDIDATES) {
    if (fs.existsSync(path.join(process.cwd(), "public", "brand", file))) {
      return `/brand/${file}`;
    }
  }
  return null;
}

export const SITE_NAME = "Biobox";

export function BrandMark({ className }: { className?: string }) {
  const logo = findLogo();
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
