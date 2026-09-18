import { loadRepository } from '../content-engine/load.ts';
import type { Entry, Kind } from '../content-engine/types.ts';

export function allEntries(): Entry[] {
  return loadRepository('content').entries;
}

export function entriesOfKind(kind: Kind): Entry[] {
  return allEntries().filter((entry) => entry.kind === kind);
}

export function findEntry(kind: Kind, slug: string): Entry | undefined {
  return entriesOfKind(kind).find((entry) => entry.slug === slug);
}

export function neighbours(kind: Kind, slug: string): { prev?: Entry; next?: Entry } {
  const sorted = entriesOfKind(kind).sort((a, b) => a.title.localeCompare(b.title));
  const index = sorted.findIndex((entry) => entry.slug === slug);
  if (index === -1) return {};
  const result: { prev?: Entry; next?: Entry } = {};
  const prev = sorted[index - 1];
  const next = sorted[index + 1];
  if (prev) result.prev = prev;
  if (next) result.next = next;
  return result;
}
