import type { Entry } from '../content-engine/types.ts';
import { allEntries } from './content.ts';
import { entryHref } from './routes.ts';

export interface SuggestItem {
  title: string;
  href: string;
}

interface SearchDoc {
  entry: Entry;
  title: string;
}

interface Scored {
  doc: SearchDoc;
  score: number;
}

let index: SearchDoc[] | null = null;

function build(loader: () => Entry[]): SearchDoc[] {
  return loader().map((entry) => ({ entry, title: entry.title.toLowerCase() }));
}

export function rebuildIndex(loader: () => Entry[] = allEntries): void {
  try {
    index = build(loader);
  } catch (error) {
    console.error('[search] 索引构建失败，保留上一版索引：', error);
    index ??= [];
  }
}

function documents(): SearchDoc[] {
  if (index === null) rebuildIndex();
  return index ?? [];
}

function score(title: string, query: string): number {
  if (title === query) return 0;
  if (title.startsWith(query)) return 1;
  if (title.includes(query)) return 2;
  return -1;
}

export function searchEntries(query: string): Entry[] {
  const normalised = query.trim().toLowerCase();
  if (normalised === '') return [];

  return documents()
    .map((doc): Scored => ({ doc, score: score(doc.title, normalised) }))
    .filter((item) => item.score >= 0)
    .sort(
      (a, b) =>
        a.score - b.score ||
        b.doc.entry.updatedAt.localeCompare(a.doc.entry.updatedAt) ||
        a.doc.entry.slug.localeCompare(b.doc.entry.slug),
    )
    .map((item) => item.doc.entry);
}

export function suggest(query: string, limit = 6): SuggestItem[] {
  return searchEntries(query)
    .slice(0, limit)
    .map((entry) => ({ title: entry.title, href: entryHref(entry) }));
}

function distance(a: string, b: string): number {
  let previous: number[] = [];
  for (let j = 0; j <= b.length; j += 1) previous.push(j);

  for (let i = 1; i <= a.length; i += 1) {
    const current: number[] = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      current.push(
        Math.min((current[j - 1] ?? 0) + 1, (previous[j] ?? 0) + 1, (previous[j - 1] ?? 0) + cost),
      );
    }
    previous = current;
  }

  return previous[b.length] ?? 0;
}

export function closestEntries(query: string, limit = 3): Entry[] {
  const normalised = query.trim().toLowerCase();
  if (normalised === '') return [];

  return documents()
    .map((doc) => ({ doc, distance: distance(normalised, doc.title) }))
    .sort((a, b) => a.distance - b.distance || a.doc.entry.slug.localeCompare(b.doc.entry.slug))
    .slice(0, limit)
    .map((item) => item.doc.entry);
}
