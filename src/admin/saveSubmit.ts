import { join } from 'node:path';
import type { Kind } from '../content-engine/types.ts';
import { FIELD_SCHEMA } from './fields.ts';
import { parseSaveForm } from './parseForm.ts';
import { saveEntry } from '../server/writeback.ts';

export interface SaveFailure {
  errors: Record<string, string>;
  values: Record<string, unknown>;
  blocks: Record<string, string>;
  currentImage: string | null;
}

export type SubmitResult =
  | { kind: 'saved'; redirect: string }
  | { kind: 'rejected'; redirectTo: string; failure: SaveFailure }
  | { kind: 'unreadable' };

const REASONS: Record<string, string> = {
  slug_taken: 'That slug is already used by another entry. Nothing was saved.',
  entry_not_found: 'That entry no longer exists. Nothing was saved.',
  push_conflict:
    'Someone else changed this file on the server first. Nothing was saved. Reload and try again.',
  image_too_large: 'The image is larger than 1 MB.',
  bad_image: 'Images must be png, jpg, jpeg, webp or gif, lowercase only, with one extension, and not empty.',
};

function labelOf(kind: Kind, field: string): string {
  return FIELD_SCHEMA[kind].find((item) => item.name === field)?.label ?? field;
}

function isMissing(kind: Kind, fields: Record<string, unknown>, field: string): boolean {
  const spec = FIELD_SCHEMA[kind].find((item) => item.name === field);
  if (spec === undefined || !spec.required) return false;
  const value = fields[field];
  return value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
}

export async function submitSave(
  form: FormData,
  actor: string,
  currentImage: string | null,
): Promise<SubmitResult> {
  const parsed = parseSaveForm(form);
  if ('error' in parsed) return { kind: 'unreadable' };

  const slug = typeof parsed.fields.slug === 'string' ? parsed.fields.slug : '';
  const redirectTo =
    parsed.intent === 'create'
      ? `/admin/new/${parsed.kind}`
      : `/admin/edit/${parsed.kind}/${slug}`;

  const failure = (errors: Record<string, string>): SubmitResult => ({
    kind: 'rejected',
    redirectTo,
    failure: { errors, values: parsed.fields, blocks: parsed.blocks, currentImage },
  });

  const image =
    parsed.image === null
      ? null
      : { fileName: parsed.image.name, bytes: new Uint8Array(await parsed.image.arrayBuffer()) };

  const root = process.cwd();
  const outcome = await saveEntry(
    {
      kind: parsed.kind,
      intent: parsed.intent,
      fields: parsed.fields,
      blocks: parsed.blocks,
      image,
    },
    actor,
    { repoRoot: root, contentRoot: join(root, 'content'), imagesRoot: join(root, 'public', 'images') },
  );

  if (outcome.ok) {
    return { kind: 'saved', redirect: `/admin/edit/${parsed.kind}/${outcome.slug}` };
  }

  const reason = REASONS[outcome.code];
  if (reason !== undefined) return failure({ [outcome.field ?? 'form']: reason });

  const field = outcome.field ?? '';
  if (field === '') return failure({ form: 'This entry could not be saved. Nothing was written.' });
  if (isMissing(parsed.kind, parsed.fields, field)) {
    return failure({ [field]: `${labelOf(parsed.kind, field)} is required.` });
  }
  return failure({ [field]: `${labelOf(parsed.kind, field)} could not be accepted.` });
}
