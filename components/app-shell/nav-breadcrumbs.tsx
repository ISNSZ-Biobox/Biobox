"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

/** Route segments that read badly as raw slugs. */
const SECTION_LABELS: Record<string, string> = {
  all: "All entries",
  molecules: "Molecules",
  concepts: "Concepts",
  bookmarks: "Bookmarks",
  "case-studies": "Case studies",
  units: "Units",
  flashcards: "Flashcards",
  resources: "Resources",
  support: "Contact",
  faq: "Help",
  practice: "Practice",
};

function humanize(segment: string) {
  return segment
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * `default` is the full trail (md and up). `compact` is a single line for the narrow header:
 * a back link to the parent level plus the current page, which is the only "where am I" cue
 * available below 768px. Both read the same `SECTION_LABELS` map.
 */
export function NavBreadcrumbs({ variant = "default" }: { variant?: "default" | "compact" }) {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);

  if (variant === "compact") {
    if (segments.length === 0) return null;

    const parentSegments = segments.slice(0, -1);
    const parentHref = parentSegments.length ? `/${parentSegments.join("/")}/` : "/";
    const parentLabel = parentSegments.length
      ? (SECTION_LABELS[parentSegments[parentSegments.length - 1]] ??
        humanize(decodeURIComponent(parentSegments[parentSegments.length - 1])))
      : "Home";
    const currentLabel =
      SECTION_LABELS[segments[segments.length - 1]] ??
      humanize(decodeURIComponent(segments[segments.length - 1]));

    return (
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
        <Link
          href={parentHref}
          className="inline-flex shrink-0 items-center gap-1 rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
        >
          <ChevronLeft className="size-3.5" aria-hidden />
          {parentLabel}
        </Link>
        <span className="text-border" aria-hidden>
          /
        </span>
        <span className="truncate font-medium">{currentLabel}</span>
      </nav>
    );
  }

  if (segments.length === 0) {
    return (
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbPage>Home</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    );
  }

  const crumbs = segments.map((segment, index) => ({
    label: SECTION_LABELS[segment] ?? humanize(decodeURIComponent(segment)),
    href: `/${segments.slice(0, index + 1).join("/")}/`,
    isLast: index === segments.length - 1,
  }));

  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link href="/">Home</Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        {crumbs.map((crumb) => (
          <Fragment key={crumb.href}>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              {crumb.isLast ? (
                <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
              ) : (
                <BreadcrumbLink asChild>
                  <Link href={crumb.href}>{crumb.label}</Link>
                </BreadcrumbLink>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
