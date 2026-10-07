/**
 * The docs surface's name for the table of contents.
 *
 * The implementation moved to `components/table-of-contents.tsx`: the docs view and the
 * entry view both show this list, and the two copies had already drifted apart once
 * before (`lib/headings.ts` was extracted for the same reason). Keeping one copy is what
 * lets the marker that tracks the current section be written once instead of twice.
 *
 * This module stays as the docs view's own import path.
 */
export { TableOfContents as DocsToc } from "@/components/table-of-contents";
