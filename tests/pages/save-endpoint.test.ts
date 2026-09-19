import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { APIContext, AstroCookies } from 'astro';
import { describe, expect, it } from 'vitest';
import { POST } from '../../src/pages/admin/api/save.ts';
import { hashToken } from '../../src/server/auth.ts';
import { CSRF_HEADER, CSRF_VALUE, SESSION_COOKIE } from '../../src/server/session.ts';

const TAXONOMY = readFileSync('content/taxonomy.json', 'utf8');
const KINDS = ['molecule', 'concept', 'case', 'resource', 'help'];
const TOKEN = 'test-session-token';

function run(args: string[], cwd: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

interface World {
  repo: string;
}

function makeWorld(): World & { restore: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'biobox-endpoint-'));
  const remote = join(root, 'remote.git');
  const repo = join(root, 'repo');

  execFileSync('git', ['init', '--bare', '-b', 'main', remote], { encoding: 'utf8' });
  mkdirSync(repo);
  run(['init', '-b', 'main'], repo);
  run(['config', 'user.email', 'tester@example.com'], repo);
  run(['config', 'user.name', 'tester'], repo);
  run(['config', 'commit.gpgsign', 'false'], repo);

  const contentRoot = join(repo, 'content');
  for (const kind of KINDS) mkdirSync(join(contentRoot, kind), { recursive: true });
  mkdirSync(join(repo, 'public', 'images'), { recursive: true });
  mkdirSync(join(repo, 'data'), { recursive: true });
  writeFileSync(join(repo, '.gitignore'), 'data/\n', 'utf8');
  writeFileSync(join(contentRoot, 'taxonomy.json'), TAXONOMY, 'utf8');
  writeFileSync(
    join(repo, 'data', 'sessions.json'),
    JSON.stringify([
      {
        tokenHash: hashToken(TOKEN),
        username: 'alice',
        createdAt: '2026-09-18T00:00:00.000Z',
        expiresAt: '2099-01-01T00:00:00.000Z',
      },
    ]),
    'utf8',
  );

  run(['add', '.'], repo);
  run(['commit', '-m', 'init'], repo);
  run(['remote', 'add', 'origin', remote], repo);
  run(['push', '-u', 'origin', 'main'], repo);

  const original = process.cwd();
  process.chdir(repo);
  return { repo, restore: () => process.chdir(original) };
}

async function inWorld<T>(body: (world: World) => Promise<T>): Promise<T> {
  const world = makeWorld();
  try {
    return await body(world);
  } finally {
    world.restore();
  }
}

function requestWith(options: { csrf: boolean; payload?: unknown; image?: File }): Request {
  const form = new FormData();
  if (options.payload !== undefined) form.set('payload', JSON.stringify(options.payload));
  if (options.image !== undefined) form.set('image', options.image);

  const headers: Record<string, string> = {};
  if (options.csrf) headers[CSRF_HEADER] = CSRF_VALUE;

  return new Request('http://localhost/admin/api/save', { method: 'POST', headers, body: form });
}

function cookiesWith(token: string | null): AstroCookies {
  return {
    get: (name: string) =>
      name === SESSION_COOKIE && token !== null ? { value: token } : undefined,
  } as unknown as AstroCookies;
}

const context = (request: Request, cookies: AstroCookies): APIContext =>
  ({ request, cookies }) as unknown as APIContext;

const VALID_PAYLOAD = {
  kind: 'case',
  intent: 'create',
  fields: {
    title: 'Endpoint case',
    slug: 'sample-endpoint',
    kind: 'case',
    units: ['unit-placeholder'],
    level: 'BOTH',
    tags: ['ecology'],
    sources: [{ label: 'Oxford IB Biology 2023, p.311' }],
    exampleQ: { question: 'Why?', answer: 'Because.' },
  },
  blocks: { Definition: 'D', Diagram: 'G', Background: 'B', Mechanism: 'M', Evidence: 'E' },
};

describe('POST /admin/api/save：鉴权与 CSRF 分流', () => {
  it('无会话 → 401 unauthenticated', async () => {
    await inWorld(async () => {
      const response = await POST(
        context(requestWith({ csrf: true, payload: VALID_PAYLOAD }), cookiesWith(null)),
      );

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ ok: false, code: 'unauthenticated' });
    });
  });

  it('会话无效（token 对不上）→ 401', async () => {
    await inWorld(async () => {
      const response = await POST(
        context(requestWith({ csrf: true, payload: VALID_PAYLOAD }), cookiesWith('wrong-token')),
      );

      expect(response.status).toBe(401);
    });
  });

  it('有会话但缺 CSRF 头 → 400 missing_csrf', async () => {
    await inWorld(async () => {
      const response = await POST(
        context(requestWith({ csrf: false, payload: VALID_PAYLOAD }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ ok: false, code: 'missing_csrf' });
    });
  });
});

describe('POST /admin/api/save：请求体校验', () => {
  it('缺少 payload 字段 → 400 invalid_field', async () => {
    await inWorld(async () => {
      const response = await POST(context(requestWith({ csrf: true }), cookiesWith(TOKEN)));

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: 'invalid_field' });
    });
  });

  it('payload 不是对象 → 400 invalid_field', async () => {
    await inWorld(async () => {
      const response = await POST(
        context(requestWith({ csrf: true, payload: 'not-an-object' }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: 'invalid_field' });
    });
  });

  it.each([
    ['kind 不在枚举内', { ...VALID_PAYLOAD, kind: 'unknown' }],
    ['intent 非法', { ...VALID_PAYLOAD, intent: 'upsert' }],
    ['blocks 值不是字符串', { ...VALID_PAYLOAD, blocks: { Definition: { nested: true } } }],
    ['fields 不是对象', { ...VALID_PAYLOAD, fields: 'nope' }],
  ])('%s → 400 invalid_field', async (_label, payload) => {
    await inWorld(async () => {
      const response = await POST(
        context(requestWith({ csrf: true, payload }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: 'invalid_field' });
    });
  });
});

describe('POST /admin/api/save：完整通路', () => {
  it('合法保存 → 200，文件与提交都落盘', async () => {
    await inWorld(async (world) => {
      const response = await POST(
        context(requestWith({ csrf: true, payload: VALID_PAYLOAD }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        ok: true,
        action: 'create',
        slug: 'sample-endpoint',
        csrf: CSRF_VALUE,
      });
      expect(
        readFileSync(join(world.repo, 'content', 'case', 'sample-endpoint.md'), 'utf8'),
      ).toContain('Endpoint case');
      expect(run(['log', '-1', '--format=%s'], world.repo).trim()).toBe(
        'content(case/sample-endpoint): create by alice',
      );
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });

  it('带图片保存 → 图片落盘且与内容同一次提交', async () => {
    await inWorld(async (world) => {
      const image = new File([new Uint8Array([9, 8, 7])], 'photo.png', { type: 'image/png' });
      const response = await POST(
        context(requestWith({ csrf: true, payload: VALID_PAYLOAD, image }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(200);
      expect([...readFileSync(join(world.repo, 'public', 'images', 'sample-endpoint.png'))]).toEqual([
        9, 8, 7,
      ]);
      expect(run(['show', '--stat', '--format=%s', 'HEAD'], world.repo)).toContain(
        'public/images/sample-endpoint.png',
      );
    });
  });

  it('字段越权 → 400 invalid_field 且不落盘', async () => {
    await inWorld(async (world) => {
      const payload = { ...VALID_PAYLOAD, fields: { ...VALID_PAYLOAD.fields, type: 'lipid' } };
      const response = await POST(context(requestWith({ csrf: true, payload }), cookiesWith(TOKEN)));

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: 'invalid_field', field: 'type' });
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });

  it('slug 已占用 → 400 slug_taken', async () => {
    await inWorld(async () => {
      const first = await POST(
        context(requestWith({ csrf: true, payload: VALID_PAYLOAD }), cookiesWith(TOKEN)),
      );
      expect(first.status).toBe(200);

      const second = await POST(
        context(requestWith({ csrf: true, payload: VALID_PAYLOAD }), cookiesWith(TOKEN)),
      );

      expect(second.status).toBe(400);
      expect(await second.json()).toMatchObject({ code: 'slug_taken', field: 'slug' });
    });
  });

  it('非法图片扩展名 → 415 bad_image', async () => {
    await inWorld(async () => {
      const image = new File([new Uint8Array([1])], 'photo.svg', { type: 'image/svg+xml' });
      const response = await POST(
        context(requestWith({ csrf: true, payload: VALID_PAYLOAD, image }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(415);
      expect(await response.json()).toMatchObject({ code: 'bad_image' });
    });
  });
});
