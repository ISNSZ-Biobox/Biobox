import type { APIRoute } from 'astro';
import { join } from 'node:path';
import type { Kind } from '../../../content-engine/types.ts';
import {
  CSRF_VALUE,
  currentSession,
  hasCsrfHeader,
  jsonBadRequest,
  jsonUnauthorized,
} from '../../../server/session.ts';
import { saveEntry, type SaveDraft, type UploadedImage } from '../../../server/writeback.ts';

const KINDS: readonly Kind[] = ['molecule', 'concept', 'case', 'resource', 'help'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringRecord(value: unknown): Record<string, string> | null {
  if (!isRecord(value)) return null;
  const output: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== 'string') return null;
    output[key] = item;
  }
  return output;
}

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

export const POST: APIRoute = async ({ request, cookies }) => {
  const session = currentSession(cookies);
  if (session === null) return jsonUnauthorized();

  if (!hasCsrfHeader(request)) return jsonBadRequest('missing_csrf');

  const form = await request.formData().catch(() => null);
  if (form === null) return jsonBadRequest('invalid_field');

  const rawPayload = form.get('payload');
  if (typeof rawPayload !== 'string') return jsonBadRequest('invalid_field');

  let payload: unknown;
  try {
    payload = JSON.parse(rawPayload);
  } catch {
    return jsonBadRequest('invalid_field');
  }

  if (!isRecord(payload)) return jsonBadRequest('invalid_field');

  const kind = payload.kind;
  const intent = payload.intent;
  const fields = payload.fields;
  const blocks = stringRecord(payload.blocks);
  if (typeof kind !== 'string' || !KINDS.includes(kind as Kind)) {
    return jsonBadRequest('invalid_field');
  }
  if (intent !== 'create' && intent !== 'update') return jsonBadRequest('invalid_field');
  if (!isRecord(fields) || blocks === null) return jsonBadRequest('invalid_field');

  const upload = form.get('image');
  let image: UploadedImage | null = null;
  if (upload !== null && typeof upload !== 'string') {
    image = { fileName: upload.name, bytes: new Uint8Array(await upload.arrayBuffer()) };
  }

  const root = process.cwd();
  const draft: SaveDraft = { kind: kind as Kind, intent, fields, blocks, image };
  const outcome = await saveEntry(draft, session.username, {
    repoRoot: root,
    contentRoot: join(root, 'content'),
    imagesRoot: join(root, 'public', 'images'),
  });

  if (!outcome.ok) {
    return json(outcome.status, {
      ok: false,
      code: outcome.code,
      ...(outcome.field === undefined ? {} : { field: outcome.field }),
    });
  }

  return json(200, { ok: true, action: outcome.action, slug: outcome.slug, csrf: CSRF_VALUE });
};
