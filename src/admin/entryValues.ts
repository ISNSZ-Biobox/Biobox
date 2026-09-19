import type { Entry } from '../content-engine/types.ts';
import { FIELD_SCHEMA } from './fields.ts';

export interface EntryValues {
  values: Record<string, unknown>;
  blocks: Record<string, string>;
  currentImage: string | null;
}

export function entryValues(entry: Entry): EntryValues {
  const source = entry as unknown as Record<string, unknown>;
  const values: Record<string, unknown> = {};

  for (const field of FIELD_SCHEMA[entry.kind]) {
    const value = source[field.name];
    if (value === undefined || value === null) continue;
    values[field.name] = value;
  }

  return { values, blocks: entry.blocks, currentImage: entry.image };
}
