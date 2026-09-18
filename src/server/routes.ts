import type { Entry, Kind } from '../content-engine/types.ts';

export function kindSegment(kind: Kind): string {
  if (kind === 'case') return 'case-studies';
  if (kind === 'molecule') return 'molecules';
  return 'concepts';
}

export function entryHref(entry: Entry): string {
  return `/${kindSegment(entry.kind)}/${entry.slug}`;
}
