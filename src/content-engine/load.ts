import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fail } from './errors.ts';
import { splitEntryFile } from './frontmatter.ts';
import { validateEntry, type RawEntry } from './entry.ts';
import {
  kindDirectory,
  kindFromDirectory,
  loadTaxonomy,
  type ReferenceBundle,
} from './reference.ts';
import { SAMPLE_MAX_COUNT, type Entry, type Kind } from './types.ts';

export interface ContentRepository {
  root: string;
  reference: ReferenceBundle;
  entries: Entry[];
  bySlug: Map<string, Entry>;
  samples: Entry[];
}

function listEntryFiles(root: string, kind: Kind): string[] {
  const directory = join(root, kindDirectory(kind));
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => join(directory, name));
}

export function loadRepository(contentDir: string): ContentRepository {
  const reference = loadTaxonomy(contentDir);
  const entries: Entry[] = [];

  for (const kind of (['molecule', 'concept', 'case', 'resource', 'help'] as Kind[])) {
    for (const file of listEntryFiles(contentDir, kind)) {
      const directory = kindDirectory(kind);
      const directoryKind = kindFromDirectory(directory);
      if (directoryKind === null) fail('kind', `未知的内容目录 ${directory}`, file);

      const raw = readFileSync(file, 'utf8');
      const displayPath = relative(process.cwd(), file);
      const { frontmatter, body } = splitEntryFile(raw, displayPath);
      const rawEntry: RawEntry = {
        path: displayPath,
        directoryKind,
        fileName: file.slice(file.lastIndexOf('/') + 1),
        frontmatter,
        body,
      };
      entries.push(validateEntry(rawEntry, reference));
    }
  }

  const bySlug = new Map<string, Entry>();
  for (const entry of entries) {
    const existing = bySlug.get(entry.slug);
    if (existing !== undefined) {
      fail(
        'slug',
        `slug "${entry.slug}" 重复：${existing.path} 与 ${entry.path}（slug 必须跨类型全局唯一）`,
        entry.path,
      );
    }
    bySlug.set(entry.slug, entry);
  }

  const helpOrders = new Map<number, string>();
  for (const entry of entries) {
    if (entry.kind !== 'help' || entry.order === null) continue;
    const existing = helpOrders.get(entry.order);
    if (existing !== undefined) {
      fail('order', `order ${entry.order} 重复：${existing} 与 ${entry.path}`, entry.path);
    }
    helpOrders.set(entry.order, entry.path);
  }

  const samples = entries.filter((entry) => entry.sample);
  if (samples.length > SAMPLE_MAX_COUNT) {
    fail('sample', `样例文件不得超过 ${SAMPLE_MAX_COUNT} 份，实际 ${samples.length} 份`, contentDir);
  }

  return { root: contentDir, reference, entries, bySlug, samples };
}
