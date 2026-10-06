"use client";

import { useEffect } from "react";
import { pushRecent } from "@/lib/progress";

/**
 * Records a detail-page visit in the local "recently viewed" list.
 *
 * The store dedupes by slug, so a double invocation under React strict/dev is
 * harmless and needs no extra guard.
 */
export function RecentlyViewedTracker({ slug }: { slug: string }) {
  useEffect(() => {
    pushRecent(slug);
  }, [slug]);

  return null;
}
