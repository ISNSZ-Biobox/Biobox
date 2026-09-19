import { Document, isMap, isScalar, isSeq } from 'yaml';
import { ALLOWED_FIELDS, BODY_BLOCKS } from './types.ts';
import type { Entry, Kind } from './types.ts';

function toYaml(fields: Record<string, unknown>): string {
  const document = new Document();
  document.contents = document.createNode(fields);

  if (isMap(document.contents)) {
    for (const item of document.contents.items) {
      if (isSeq(item.value) && item.value.items.every((element) => isScalar(element))) {
        item.value.flow = true;
      }
    }
  }

  return document.toString({ flowCollectionPadding: false });
}

function orderedFields(entry: Entry): Record<string, unknown> {
  const source = entry as unknown as Record<string, unknown>;
  const fields: Record<string, unknown> = {};

  for (const field of ALLOWED_FIELDS[entry.kind]) {
    const value = source[field];
    if (value === undefined || value === null) continue;
    if (field === 'sample' && value !== true) continue;
    fields[field] = value;
  }

  return fields;
}

export function renderBody(kind: Kind, blocks: Record<string, string>): string {
  return BODY_BLOCKS[kind].map((name) => `## ${name}\n${blocks[name] ?? ''}`).join('\n\n');
}

export function serializeEntry(entry: Entry): string {
  const frontmatter = `---\n${toYaml(orderedFields(entry))}---\n\n`;
  const body = renderBody(entry.kind, entry.blocks);
  return body === '' ? frontmatter : `${frontmatter}${body}\n`;
}
