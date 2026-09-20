import type { APIRoute } from 'astro';
import { join } from 'node:path';
import { BODY_BLOCKS, KINDS, type Kind } from '../../../content-engine/types.ts';
import {
  CSRF_VALUE,
  MAX_SAVE_BODY_BYTES,
  currentSession,
  hasCsrfHeader,
  jsonBadRequest,
  jsonPayloadTooLarge,
  jsonUnauthorized,
  readFormDataWithinLimit,
} from '../../../server/session.ts';
import {
  PUSH_STATE_UNKNOWN_CODE,
  ROLLBACK_FAILED_CODE,
  saveEntry,
  type SaveDraft,
  type UploadedImage,
} from '../../../server/writeback.ts';

// F-17：回滚失败时本地 / 远端 Git 状态未知。JSON 契约固定为
// `{ ok: false, code: 'rollback_failed', state: 'unknown', message }`：调用方在确认仓库状态前不得重试。
const ROLLBACK_FAILED_MESSAGE =
  'The save failed and its rollback also failed: the local and remote Git state is unknown. Do not retry before checking the repository state.';

// 阶段 1B：push 结果未知（远端可能已接受本次提交）时不 rollback。JSON 契约固定为
// `{ ok: false, code: 'push_state_unknown', state: 'unknown', message }`：调用方不得自动重试。
const PUSH_STATE_UNKNOWN_MESSAGE =
  'The save may have already reached the server: the remote Git state is unknown. Do not retry; ask an administrator to check repository state first.';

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

  // F-13：有界读取 multipart，避免解析阶段把超大 body（图片 + payload）整体读进内存。
  const bounded = await readFormDataWithinLimit(request, MAX_SAVE_BODY_BYTES);
  if (!bounded.ok) {
    return bounded.reason === 'too_large' ? jsonPayloadTooLarge() : jsonBadRequest('invalid_field');
  }
  const form = bounded.form;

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

  // I3：payload.blocks 的键必须落在当前 kind 的正文块白名单内。serialize 的 renderBody 只渲染
  // BODY_BLOCKS[kind]，白名单外的键会被静默丢弃——用户看到保存成功，正文却没存下来。
  // 必须在写盘前拒绝，并把未知块名作为 field 返回，调用方能指出具体是哪一段。
  const allowedBlocks = new Set<string>(BODY_BLOCKS[kind as Kind]);
  const unknownBlock = Object.keys(blocks).find((name) => !allowedBlocks.has(name));
  if (unknownBlock !== undefined) {
    return json(400, { ok: false, code: 'invalid_field', field: unknownBlock });
  }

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
      ...(outcome.state === undefined ? {} : { state: outcome.state }),
      ...(outcome.code === ROLLBACK_FAILED_CODE ? { message: ROLLBACK_FAILED_MESSAGE } : {}),
      ...(outcome.code === PUSH_STATE_UNKNOWN_CODE ? { message: PUSH_STATE_UNKNOWN_MESSAGE } : {}),
    });
  }

  return json(200, { ok: true, action: outcome.action, slug: outcome.slug, csrf: CSRF_VALUE });
};
