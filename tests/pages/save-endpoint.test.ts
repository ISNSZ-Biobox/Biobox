import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { APIContext, AstroCookies } from 'astro';
import { describe, expect, it, vi } from 'vitest';
import { takeFlash } from '../../src/admin/flash.ts';
import { IMAGE_MAX_BYTES, KINDS, SAMPLE_MAX_COUNT } from '../../src/content-engine/types.ts';
import { POST } from '../../src/pages/admin/api/save.ts';
import { POST as POSTForm } from '../../src/pages/admin/save.ts';
import { hashToken, readSessions } from '../../src/server/auth.ts';
import {
  CSRF_HEADER,
  CSRF_VALUE,
  MAX_SAVE_BODY_BYTES,
  SESSION_COOKIE,
} from '../../src/server/session.ts';

// F-17 后续：原子写（rename）失败无法用真实 fs 稳定触发，用文件级 partial mock 只替换
// renameSync，其余 fs 调用仍是真实实现；默认实现保持真实 rename，仅在指定目标路径时失败。
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    renameSync: vi.fn(actual.renameSync),
  };
});

const realRename = vi.mocked(renameSync).getMockImplementation();

function failRenameTo(predicate: (destination: string) => boolean): void {
  vi.mocked(renameSync).mockImplementation((from, to) => {
    if (predicate(String(to))) throw new Error('shim: renameSync failed');
    realRename?.(from, to);
  });
}

function restoreRename(): void {
  vi.mocked(renameSync).mockReset();
  if (realRename !== undefined) vi.mocked(renameSync).mockImplementation(realRename);
}

const TAXONOMY = readFileSync('content/taxonomy.json', 'utf8');
const TOKEN = 'test-session-token';
const FORM_CSRF = 'per-session-csrf-token';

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
        csrfToken: FORM_CSRF,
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

// F-11：旧版 sessions.json 没有 csrfToken 字段，读取时归一为 null（失败关闭）。
function writeLegacySession(world: World): void {
  writeFileSync(
    join(world.repo, 'data', 'sessions.json'),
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
}

function requestWith(options: { csrf: boolean; payload?: unknown; image?: File }): Request {
  const form = new FormData();
  if (options.payload !== undefined) form.set('payload', JSON.stringify(options.payload));
  if (options.image !== undefined) form.set('image', options.image);

  const headers: Record<string, string> = {};
  if (options.csrf) headers[CSRF_HEADER] = CSRF_VALUE;

  return new Request('http://localhost/admin/api/save', { method: 'POST', headers, body: form });
}

type CookieJar = AstroCookies & { deleted: string[] };

function cookiesWith(token: string | null): CookieJar {
  const deleted: string[] = [];
  return {
    deleted,
    get: (name: string) =>
      name === SESSION_COOKIE && token !== null ? { value: token } : undefined,
    delete: (name: string) => {
      deleted.push(name);
    },
  } as unknown as CookieJar;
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
      const payload = {
        ...VALID_PAYLOAD,
        fields: { ...VALID_PAYLOAD.fields, imageAlt: 'A labelled diagram' },
      };
      const response = await POST(
        context(requestWith({ csrf: true, payload, image }), cookiesWith(TOKEN)),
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

const VALID_FORM_FIELDS: [string, string][] = [
  ['intent', 'create'],
  ['kind', 'case'],
  ['slug', 'sample-form-csrf'],
  ['title', 'Form CSRF case'],
  ['level', 'BOTH'],
  ['units', 'unit-placeholder'],
  ['tags', 'ecology'],
  ['sources', 'Oxford | https://example.com/x'],
  ['exampleQ.question', 'Q?'],
  ['exampleQ.answer', 'A.'],
  ['Definition', 'D'],
  ['Diagram', 'G'],
  ['Background', 'B'],
  ['Mechanism', 'M'],
  ['Evidence', 'E'],
];

function formRequestWith(
  csrf: string | null,
  entries: [string, string][],
  options: { image?: File; removeImage?: boolean } = {},
): Request {
  const form = new FormData();
  if (csrf !== null) form.append('_csrf', csrf);
  for (const [key, value] of entries) form.append(key, value);
  if (options.image !== undefined) form.append('imageFile', options.image);
  if (options.removeImage === true) form.append('removeImage', 'on');
  return new Request('http://localhost/admin/save', { method: 'POST', body: form });
}

function formRequest(csrf: string | null): Request {
  return formRequestWith(csrf, VALID_FORM_FIELDS);
}

describe('POST /admin/save：HTML 表单的 CSRF 必须绑定会话', () => {
  it('提交公开常量（旧实现认的值）→ 400，不再被当作有效凭据', async () => {
    await inWorld(async () => {
      const response = await POSTForm(context(formRequest(CSRF_VALUE), cookiesWith(TOKEN)));

      expect(response.status).toBe(400);
    });
  });

  it('提交本会话的 token → 通过（303 跳转）', async () => {
    await inWorld(async () => {
      const response = await POSTForm(context(formRequest(FORM_CSRF), cookiesWith(TOKEN)));

      expect(response.status).toBe(303);
    });
  });

  it('缺 _csrf 字段 → 400', async () => {
    await inWorld(async () => {
      const response = await POSTForm(context(formRequest(null), cookiesWith(TOKEN)));

      expect(response.status).toBe(400);
    });
  });

  it('旧会话没有 csrfToken → 主动失效并回登录页，而不是死锁（F-11）', async () => {
    await inWorld(async (world) => {
      writeLegacySession(world);
      const cookies = cookiesWith(TOKEN);

      const response = await POSTForm(context(formRequest(CSRF_VALUE), cookies));

      expect(response.status).toBe(303);
      expect(response.headers.get('location')).toBe('/admin/login');
      expect(cookies.deleted).toContain(SESSION_COOKIE);
      expect(readSessions(join(world.repo, 'data'))).toHaveLength(0);
    });
  });

  it('旧会话调 JSON 保存 → 401 unauthenticated；旧 CSRF 常量不会被当作凭据（F-11）', async () => {
    await inWorld(async (world) => {
      writeLegacySession(world);
      const cookies = cookiesWith(TOKEN);

      const response = await POST(
        context(requestWith({ csrf: true, payload: VALID_PAYLOAD }), cookies),
      );

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ ok: false, code: 'unauthenticated' });
      expect(cookies.deleted).toContain(SESSION_COOKIE);
      expect(readSessions(join(world.repo, 'data'))).toHaveLength(0);
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });
});

describe('POST /admin/api/save：图片必须非空', () => {
  it('0 字节图片 → 415 bad_image，且内容与图片都不落盘', async () => {
    await inWorld(async (world) => {
      const before = run(['rev-list', '--count', 'HEAD'], world.repo).trim();
      const image = new File([new Uint8Array(0)], 'photo.png', { type: 'image/png' });

      const response = await POST(
        context(requestWith({ csrf: true, payload: VALID_PAYLOAD, image }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(415);
      expect(await response.json()).toMatchObject({ code: 'bad_image' });
      expect(existsSync(join(world.repo, 'public', 'images', 'sample-endpoint.png'))).toBe(false);
      expect(existsSync(join(world.repo, 'content', 'case', 'sample-endpoint.md'))).toBe(false);
      expect(run(['rev-list', '--count', 'HEAD'], world.repo).trim()).toBe(before);
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });
});

// F-03：重复的 help.order 会让读取侧 loadRepository 抛错（全站 500），API 必须在写盘前拒绝。
describe('POST /admin/api/save：help.order 全局唯一（F-03）', () => {
  const helpPayload = (slug: string, order: number) => ({
    kind: 'help',
    intent: 'create',
    fields: { title: 'Help title', slug, kind: 'help', order },
    blocks: { Answer: 'Press the button.' },
  });

  it('重复 order → 400 invalid_field field=order，无文件、HEAD 不变、无提交', async () => {
    await inWorld(async (world) => {
      const first = await POST(
        context(
          requestWith({ csrf: true, payload: helpPayload('sample-help-first', 0) }),
          cookiesWith(TOKEN),
        ),
      );
      expect(first.status).toBe(200);

      const before = run(['rev-list', '--count', 'HEAD'], world.repo).trim();
      const second = await POST(
        context(
          requestWith({ csrf: true, payload: helpPayload('sample-help-second', 0) }),
          cookiesWith(TOKEN),
        ),
      );

      expect(second.status).toBe(400);
      expect(await second.json()).toEqual({ ok: false, code: 'invalid_field', field: 'order' });
      expect(existsSync(join(world.repo, 'content', 'help', 'sample-help-second.md'))).toBe(false);
      expect(run(['rev-list', '--count', 'HEAD'], world.repo).trim()).toBe(before);
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });
});

// F-17：回滚自身失败无法用真实 git 稳定触发，用 PATH 上的 git shim 让 `reset --mixed` 失败，
// 并把每次调用追加到日志：既能构造回滚失败，也能断言回滚只被尝试一次（不重复副作用）。
async function withFailingGitReset<T>(body: () => Promise<T>): Promise<{ result: T; resets: number }> {
  const directory = mkdtempSync(join(tmpdir(), 'biobox-endpoint-shim-'));
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const log = join(directory, 'reset-calls.log');
  writeFileSync(
    join(directory, 'git'),
    `#!/bin/sh\nif [ "$1" = reset ] && [ "$2" = --mixed ]; then\n  printf 'call\\n' >> "${log}"\n  echo 'shim: refusing reset --mixed' 1>&2\n  exit 1\nfi\nexec "${real}" "$@"\n`,
    { mode: 0o755 },
  );

  const original = process.env.PATH;
  process.env.PATH = `${directory}:${original ?? ''}`;
  try {
    const result = await body();
    const logged = existsSync(log) ? readFileSync(log, 'utf8') : '';
    return { result, resets: logged.split('\n').filter((line) => line !== '').length };
  } finally {
    process.env.PATH = original;
    rmSync(directory, { recursive: true, force: true });
  }
}

// F-17：只有明确的 push conflict 才走回滚（远端不可达现在是 503 未知、不回滚），所以先用另一个
// clone 推进同一文件，让本次 push 非快进、pull --rebase 必然冲突，再用 reset shim 让回滚失败。
function advanceRemoteSameFile(world: World, path: string): void {
  const other = join(world.repo, '..', 'other');
  execFileSync('git', ['clone', join(world.repo, '..', 'remote.git'), other], { encoding: 'utf8' });
  run(['config', 'user.email', 'other@example.com'], other);
  run(['config', 'user.name', 'other'], other);
  run(['config', 'commit.gpgsign', 'false'], other);
  mkdirSync(join(other, ...path.split('/').slice(0, -1)), { recursive: true });
  writeFileSync(join(other, path), 'theirs\n', 'utf8');
  run(['add', '.'], other);
  run(['commit', '-m', 'theirs'], other);
  run(['push'], other);
}

// F-17：回滚失败时本地 / 远端 Git 状态未知。API 必须给出稳定 JSON（非 2xx、no-store、
// 声明状态未知），HTML 必须走 PRG + flash，而不是让异常冒泡成框架级 500。
describe('保存路径：回滚自身失败（F-17）', () => {
  it('JSON：明确冲突且 reset --mixed 失败 → 500 rollback_failed / state unknown，no-store JSON', async () => {
    await inWorld(async (world) => {
      advanceRemoteSameFile(world, 'content/case/sample-endpoint.md');
      const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const { result: response, resets } = await withFailingGitReset(async () =>
          POST(context(requestWith({ csrf: true, payload: VALID_PAYLOAD }), cookiesWith(TOKEN))),
        );

        expect(response.status).toBe(500);
        expect(response.headers.get('content-type')).toContain('application/json');
        expect(response.headers.get('cache-control')).toBe('no-store');
        const body = (await response.json()) as {
          ok: boolean;
          code: string;
          state?: string;
          message?: string;
        };
        expect(body).toMatchObject({ ok: false, code: 'rollback_failed', state: 'unknown' });
        expect(body.message).toContain('unknown');
        expect(body.message).toMatch(/do not retry/i);
        expect(resets).toBe(1);
      } finally {
        errorLog.mockRestore();
      }
    });
  });

  it('HTML：同样 303 PRG + flash，文案要求不要重复提交并检查 Git 状态', async () => {
    await inWorld(async (world) => {
      advanceRemoteSameFile(world, 'content/case/sample-form-csrf.md');
      const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const { result: response, resets } = await withFailingGitReset(async () =>
          POSTForm(context(formRequest(FORM_CSRF), cookiesWith(TOKEN))),
        );

        expect(response.status).toBe(303);
        const location = response.headers.get('location') ?? '';
        expect(location.startsWith('/admin/new/case?resume=')).toBe(true);
        const token = new URL(location, 'http://localhost').searchParams.get('resume');
        const flash = takeFlash(token);
        expect(flash?.errors.form).toContain('Git state is unknown');
        expect(flash?.errors.form).toMatch(/do not submit/i);
        expect(resets).toBe(1);
      } finally {
        errorLog.mockRestore();
      }
    });
  });
});

// 阶段 1B：push 结果无法确认（远端不可达 / 确认查询失败）时远端可能已接受本次提交，绝不能回滚。
// 端点必须给稳定未知状态 + 不要重试文案，且本地提交与目标文件保持原样，等待人工核对远端。
describe('保存路径：push 结果未知（阶段 1B）', () => {
  it('JSON：远端不可达 → 503 push_state_unknown / state unknown + 不要重试文案，不 reset、不 rollback', async () => {
    await inWorld(async (world) => {
      run(['remote', 'set-url', 'origin', join(world.repo, 'missing.git')], world.repo);
      const before = run(['rev-list', '--count', 'HEAD'], world.repo).trim();
      const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const { result: response, resets } = await withFailingGitReset(async () =>
          POST(context(requestWith({ csrf: true, payload: VALID_PAYLOAD }), cookiesWith(TOKEN))),
        );

        expect(response.status).toBe(503);
        expect(response.headers.get('content-type')).toContain('application/json');
        expect(response.headers.get('cache-control')).toBe('no-store');
        const body = (await response.json()) as {
          ok: boolean;
          code: string;
          state?: string;
          message?: string;
        };
        expect(body).toMatchObject({ ok: false, code: 'push_state_unknown', state: 'unknown' });
        expect(body.message).toContain('unknown');
        expect(body.message).toMatch(/do not retry/i);
        expect(body.message).toMatch(/check repository/i);
        // 状态未知时本地回滚会让两侧分叉：reset --mixed 一次都不能发生。
        expect(resets).toBe(0);
      } finally {
        errorLog.mockRestore();
      }

      // 本地提交与目标文件保持保存后原样（unknown 不 rollback）。
      expect(existsSync(join(world.repo, 'content', 'case', 'sample-endpoint.md'))).toBe(true);
      expect(run(['rev-list', '--count', 'HEAD'], world.repo).trim()).toBe(String(Number(before) + 1));
      expect(run(['log', '-1', '--format=%s'], world.repo).trim()).toBe(
        'content(case/sample-endpoint): create by alice',
      );
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });

  it('HTML：远端不可达 → 303 PRG + flash 不要重复提交，不 reset、不 rollback', async () => {
    await inWorld(async (world) => {
      run(['remote', 'set-url', 'origin', join(world.repo, 'missing.git')], world.repo);
      const before = run(['rev-list', '--count', 'HEAD'], world.repo).trim();
      const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        const { result: response, resets } = await withFailingGitReset(async () =>
          POSTForm(context(formRequest(FORM_CSRF), cookiesWith(TOKEN))),
        );

        expect(response.status).toBe(303);
        const location = response.headers.get('location') ?? '';
        expect(location.startsWith('/admin/new/case?resume=')).toBe(true);
        const token = new URL(location, 'http://localhost').searchParams.get('resume');
        const flash = takeFlash(token);
        expect(flash?.errors.form).toContain('Git state is unknown');
        expect(flash?.errors.form).toMatch(/do not submit/i);
        // 已填内容与正文原样退回，用户不需要重填（更不允许重复提交）。
        expect(flash?.values.title).toBe('Form CSRF case');
        expect(flash?.blocks.Definition).toBe('D');
        expect(resets).toBe(0);
      } finally {
        errorLog.mockRestore();
      }

      expect(existsSync(join(world.repo, 'content', 'case', 'sample-form-csrf.md'))).toBe(true);
      expect(run(['rev-list', '--count', 'HEAD'], world.repo).trim()).toBe(String(Number(before) + 1));
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });
});

// F-17 后续：原子写（rename）失败但 rollback 成功时，状态已经恢复到保存前：端点层必须给出
// 稳定的失败响应（JSON 500 write_failed / HTML 303 + flash），而不是裸 500。
describe('保存路径：原子写失败且 rollback 成功（F-17 后续）', () => {
  it('JSON：正文 rename 失败 → 500 write_failed，无文件、无提交、工作区干净', async () => {
    await inWorld(async (world) => {
      // process.cwd() 才是写回层实际拼出的目标路径（chdir 会解析 /var → /private/var 符号链接）。
      const mdPath = join(process.cwd(), 'content', 'case', 'sample-endpoint.md');
      const before = run(['rev-list', '--count', 'HEAD'], world.repo).trim();
      const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

      failRenameTo((destination) => destination === mdPath);
      try {
        const response = await POST(
          context(requestWith({ csrf: true, payload: VALID_PAYLOAD }), cookiesWith(TOKEN)),
        );

        expect(response.status).toBe(500);
        expect(response.headers.get('content-type')).toContain('application/json');
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.json()).toEqual({ ok: false, code: 'write_failed' });
        // 异常没有被静默吞掉：进日志，便于线上定位。
        expect(errorLog).toHaveBeenCalledWith(
          expect.stringContaining('rollback restored the previous state'),
          expect.objectContaining({ code: 'write_failed' }),
        );
      } finally {
        restoreRename();
        errorLog.mockRestore();
      }

      expect(existsSync(mdPath)).toBe(false);
      expect(run(['rev-list', '--count', 'HEAD'], world.repo).trim()).toBe(before);
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });

  it('HTML：正文 rename 失败 → 303 PRG + flash 稳定失败文案，不产生裸 500', async () => {
    await inWorld(async (world) => {
      const mdPath = join(process.cwd(), 'content', 'case', 'sample-form-csrf.md');
      const before = run(['rev-list', '--count', 'HEAD'], world.repo).trim();
      const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});

      failRenameTo((destination) => destination === mdPath);
      try {
        const response = await POSTForm(context(formRequest(FORM_CSRF), cookiesWith(TOKEN)));

        expect(response.status).toBe(303);
        const location = response.headers.get('location') ?? '';
        expect(location.startsWith('/admin/new/case?resume=')).toBe(true);
        const token = new URL(location, 'http://localhost').searchParams.get('resume');
        const flash = takeFlash(token);
        // 回滚成功 = 什么都没写：按既有的通用保存失败文案提示，不要求检查 Git 状态。
        expect(flash?.errors.form).toContain('could not be saved');
        expect(flash?.errors.form).toContain('Nothing was written');
      } finally {
        restoreRename();
        errorLog.mockRestore();
      }

      expect(existsSync(mdPath)).toBe(false);
      expect(run(['rev-list', '--count', 'HEAD'], world.repo).trim()).toBe(before);
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });
});

// F-13：应用层有界请求体。Content-Length 优先检查；声明超限或流式读取越界都返回稳定 413，
// 但低于上限的合法请求（含 1MB 内的图片）必须继续走原有业务校验。
describe('保存请求体上限（F-13）', () => {
  it('声明 Content-Length 超限 → 413 payload_too_large，未落盘', async () => {
    await inWorld(async (world) => {
      const request = new Request('http://localhost/admin/api/save', {
        method: 'POST',
        headers: {
          [CSRF_HEADER]: CSRF_VALUE,
          'content-type': 'multipart/form-data; boundary=irrelevant',
          'content-length': String(MAX_SAVE_BODY_BYTES + 1),
        },
        body: 'x',
      });

      const response = await POST(context(request, cookiesWith(TOKEN)));

      expect(response.status).toBe(413);
      expect(await response.json()).toEqual({ ok: false, code: 'payload_too_large' });
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });

  it('没有 Content-Length 的超大流式 body → 413，未进入表单解析', async () => {
    await inWorld(async (world) => {
      const request = new Request('http://localhost/admin/api/save', {
        method: 'POST',
        headers: {
          [CSRF_HEADER]: CSRF_VALUE,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: 'x'.repeat(MAX_SAVE_BODY_BYTES + 1),
      });

      const response = await POST(context(request, cookiesWith(TOKEN)));

      expect(response.status).toBe(413);
      expect(await response.json()).toEqual({ ok: false, code: 'payload_too_large' });
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });

  it('HTML 表单超限 → 413 纯文本，不产生表单错误页', async () => {
    await inWorld(async () => {
      const request = new Request('http://localhost/admin/save', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'x'.repeat(MAX_SAVE_BODY_BYTES + 1),
      });

      const response = await POSTForm(context(request, cookiesWith(TOKEN)));

      expect(response.status).toBe(413);
      expect((await response.text()).toLowerCase()).toContain('too large');
    });
  });

  it('图片 1MB 业务规则不受 body 上限影响：超过 1MB 的图片 → 413 image_too_large', async () => {
    await inWorld(async (world) => {
      const image = new File([new Uint8Array(IMAGE_MAX_BYTES + 1)], 'photo.png', {
        type: 'image/png',
      });
      const response = await POST(
        context(requestWith({ csrf: true, payload: VALID_PAYLOAD, image }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(413);
      expect(await response.json()).toMatchObject({ code: 'image_too_large' });
      expect(existsSync(join(world.repo, 'public', 'images', 'sample-endpoint.png'))).toBe(false);
    });
  });
});

// F-20：HTML 表单错误必须是可操作的 HTML 页（带标题与返回入口），而不是裸文本 `Bad request`。
// 状态码保持 400 不变。
describe('POST /admin/save：HTML 错误响应可操作（F-20）', () => {
  it('缺 _csrf → 400 HTML：标题、返回登录入口，不是裸文本', async () => {
    await inWorld(async () => {
      const response = await POSTForm(context(formRequest(null), cookiesWith(TOKEN)));

      expect(response.status).toBe(400);
      expect(response.headers.get('content-type')).toContain('text/html');
      const html = await response.text();
      expect(html).toContain('<h1');
      expect(html).toContain('/admin/login');
      expect(html).not.toContain('Bad request');
    });
  });

  it('表单不可读（kind 非法）→ 400 HTML：返回新建立项入口，不是裸文本', async () => {
    await inWorld(async () => {
      const form = new FormData();
      form.append('_csrf', FORM_CSRF);
      form.append('kind', 'not-a-kind');
      const request = new Request('http://localhost/admin/save', { method: 'POST', body: form });

      const response = await POSTForm(context(request, cookiesWith(TOKEN)));

      expect(response.status).toBe(400);
      expect(response.headers.get('content-type')).toContain('text/html');
      const html = await response.text();
      expect(html).toContain('could not be read');
      expect(html).toContain('/admin/new');
      expect(html).not.toContain('Bad request');
    });
  });
});

// F-09：写入路径必须在落盘 / commit / push 之前用读取侧口径（文件名 sample-* 且 sample: true）
// 统计样例数量；达到上限的新建样例返回稳定 400，update 自身已有样例不受影响。
function seedSampleEntries(world: World, count: number): string[] {
  const slugs: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const slug = `sample-seed-${index}`;
    writeFileSync(
      join(world.repo, 'content', 'case', `${slug}.md`),
      [
        '---',
        `title: Seed sample ${index}`,
        `slug: ${slug}`,
        'kind: case',
        'author: tester',
        'updatedAt: 2026-09-18',
        'sample: true',
        'units:',
        '  - unit-placeholder',
        'level: BOTH',
        'tags:',
        '  - ecology',
        'sources:',
        '  - label: Oxford IB Biology 2023, p.311',
        'exampleQ:',
        '  question: Why?',
        '  answer: Because.',
        '---',
        '',
        '## Definition',
        'D',
        '',
        '## Diagram',
        'G',
        '',
        '## Background',
        'B',
        '',
        '## Mechanism',
        'M',
        '',
        '## Evidence',
        'E',
        '',
      ].join('\n'),
      'utf8',
    );
    slugs.push(slug);
  }
  run(['add', '.'], world.repo);
  run(['commit', '-m', `seed ${count} samples`], world.repo);
  run(['push'], world.repo);
  return slugs;
}

describe('保存路径：样例数量上限（F-09）', () => {
  it('JSON：已有上限数量的样例 → create 第 11 个 400 sample_limit / field=sample，未落盘 / 未提交 / 远端不变', async () => {
    await inWorld(async (world) => {
      seedSampleEntries(world, SAMPLE_MAX_COUNT);
      const before = run(['rev-list', '--count', 'HEAD'], world.repo).trim();
      const remoteDir = join(world.repo, '..', 'remote.git');
      const remoteBefore = run(['--git-dir', remoteDir, 'rev-parse', 'main'], world.repo).trim();

      const response = await POST(
        context(requestWith({ csrf: true, payload: VALID_PAYLOAD }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ ok: false, code: 'sample_limit', field: 'sample' });
      expect(existsSync(join(world.repo, 'content', 'case', 'sample-endpoint.md'))).toBe(false);
      expect(run(['rev-list', '--count', 'HEAD'], world.repo).trim()).toBe(before);
      expect(run(['--git-dir', remoteDir, 'rev-parse', 'main'], world.repo).trim()).toBe(remoteBefore);
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });

  it('HTML：同样被拒 → 303 PRG + flash 文案可操作（说明没写入与如何腾出名额）', async () => {
    await inWorld(async (world) => {
      seedSampleEntries(world, SAMPLE_MAX_COUNT);
      const before = run(['rev-list', '--count', 'HEAD'], world.repo).trim();

      const response = await POSTForm(context(formRequest(FORM_CSRF), cookiesWith(TOKEN)));

      expect(response.status).toBe(303);
      const location = response.headers.get('location') ?? '';
      expect(location.startsWith('/admin/new/case?resume=')).toBe(true);
      const token = new URL(location, 'http://localhost').searchParams.get('resume');
      const flash = takeFlash(token);
      const message = flash?.errors.sample ?? '';
      expect(message).toContain('sample entries');
      expect(message).toMatch(/nothing was saved/i);
      expect(message).toContain('sample-');
      expect(existsSync(join(world.repo, 'content', 'case', 'sample-form-csrf.md'))).toBe(false);
      expect(run(['rev-list', '--count', 'HEAD'], world.repo).trim()).toBe(before);
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });
});

// I3：payload.blocks 的键必须落在 BODY_BLOCKS[kind] 内。serialize 的 renderBody 只渲染白名单块，
// 未知键会被静默丢弃——用户看到保存成功、正文却没存下来。API 必须在写盘前以 400 明确拒绝，
// 并尽量把未知块名作为 field 返回。
describe('POST /admin/api/save：payload.blocks 白名单（I3）', () => {
  it('case 带未知块 → 400 invalid_field（field=未知块名），不落盘、不提交', async () => {
    await inWorld(async (world) => {
      const payload = {
        ...VALID_PAYLOAD,
        blocks: { ...VALID_PAYLOAD.blocks, Extra: 'X' },
      };

      const response = await POST(
        context(requestWith({ csrf: true, payload }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ ok: false, code: 'invalid_field', field: 'Extra' });
      expect(existsSync(join(world.repo, 'content', 'case', 'sample-endpoint.md'))).toBe(false);
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });

  it('多个未知块 → field 是 payload 里第一个未知块（可操作定位），仍然整体拒绝', async () => {
    await inWorld(async (world) => {
      const payload = {
        ...VALID_PAYLOAD,
        blocks: { GhostOne: 'X', Definition: 'D', GhostTwo: 'Y' },
      };

      const response = await POST(
        context(requestWith({ csrf: true, payload }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        ok: false,
        code: 'invalid_field',
        field: 'GhostOne',
      });
      expect(existsSync(join(world.repo, 'content', 'case', 'sample-endpoint.md'))).toBe(false);
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });

  it('resource 不允许任何正文块 → 带块即 400 invalid_field（field=块名）', async () => {
    await inWorld(async (world) => {
      const payload = {
        kind: 'resource',
        intent: 'create',
        fields: {
          title: 'Resource with stray block',
          slug: 'sample-endpoint-res',
          kind: 'resource',
          resourceKind: 'book',
          url: 'https://example.com/book',
          why: 'Why.',
        },
        blocks: { Definition: 'D' },
      };

      const response = await POST(
        context(requestWith({ csrf: true, payload }), cookiesWith(TOKEN)),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({
        ok: false,
        code: 'invalid_field',
        field: 'Definition',
      });
      expect(existsSync(join(world.repo, 'content', 'resource', 'sample-endpoint-res.md'))).toBe(
        false,
      );
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });
});

// I1：HTML 表单里「勾选移除旧图」与「选中新文件」同时提交时，旧实现把上传静默丢掉（只删不换）。
// 端点必须走 PRG + flash 给出可操作错误并保留已填内容，而不是泛化的「表单不可读」。
describe('POST /admin/save：删除与上传同时提交（I1）', () => {
  const updateEntries = (): [string, string][] =>
    VALID_FORM_FIELDS.map(([key, value]): [string, string] =>
      key === 'intent' ? ['intent', 'update'] : [key, value],
    );

  const createEntries: [string, string][] = [
    ...VALID_FORM_FIELDS,
    ['imageAlt', 'A labelled diagram'],
  ];

  const png = (bytes: number[], name = 'photo.png'): File =>
    new File([new Uint8Array(bytes)], name, { type: 'image/png' });

  it('remove-only：勾选移除、没选文件 → 303 且真的删除旧图', async () => {
    await inWorld(async (world) => {
      const created = await POSTForm(
        context(
          formRequestWith(FORM_CSRF, createEntries, { image: png([9, 8, 7]) }),
          cookiesWith(TOKEN),
        ),
      );
      expect(created.status).toBe(303);
      const imagePath = join(world.repo, 'public', 'images', 'sample-form-csrf.png');
      expect(existsSync(imagePath)).toBe(true);

      const removed = await POSTForm(
        context(
          formRequestWith(FORM_CSRF, updateEntries(), { removeImage: true }),
          cookiesWith(TOKEN),
        ),
      );

      expect(removed.status).toBe(303);
      expect(removed.headers.get('location')).toBe('/admin/edit/case/sample-form-csrf');
      expect(existsSync(imagePath)).toBe(false);
      expect(
        readFileSync(join(world.repo, 'content', 'case', 'sample-form-csrf.md'), 'utf8'),
      ).not.toContain('image:');
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });

  // I1 后续：remove-only + 其它字段错误经 PRG 回填空表单时，flash 必须带上 removeImage 意图。
  // 否则编辑页重新渲染后复选框被取消，用户补完必填字段再提交会静默保留旧图。
  it('remove-only 但缺必填字段 → 303 PRG + flash 保留 removeImage 意图，图片未被删除', async () => {
    await inWorld(async (world) => {
      await POSTForm(
        context(
          formRequestWith(FORM_CSRF, createEntries, { image: png([9, 8, 7]) }),
          cookiesWith(TOKEN),
        ),
      );
      const imagePath = join(world.repo, 'public', 'images', 'sample-form-csrf.png');
      const commits = run(['rev-list', '--count', 'HEAD'], world.repo).trim();

      const entries = updateEntries().filter(([key]) => key !== 'title');
      const response = await POSTForm(
        context(
          formRequestWith(FORM_CSRF, entries, { removeImage: true }),
          cookiesWith(TOKEN),
        ),
      );

      expect(response.status).toBe(303);
      const location = response.headers.get('location') ?? '';
      expect(location.startsWith('/admin/edit/case/sample-form-csrf?resume=')).toBe(true);
      const flash = takeFlash(new URL(location, 'http://localhost').searchParams.get('resume'));
      expect(flash?.errors.title).toBe('Title is required.');
      expect(flash?.removeImage).toBe(true);
      // HTML 端点不预读 currentImage（编辑页会用条目当前值兜底），只要求意图与错误保留。
      // 校验失败发生在写入之前：图片仍在、没有新提交。
      expect(existsSync(imagePath)).toBe(true);
      expect(run(['rev-list', '--count', 'HEAD'], world.repo).trim()).toBe(commits);
    });
  });

  it('remove + 合法上传 → 303 PRG + flash 把错误挂到 image，保留 values/blocks，旧图与内容一字未动', async () => {
    await inWorld(async (world) => {
      await POSTForm(
        context(
          formRequestWith(FORM_CSRF, createEntries, { image: png([9, 8, 7]) }),
          cookiesWith(TOKEN),
        ),
      );
      const entryPath = join(world.repo, 'content', 'case', 'sample-form-csrf.md');
      const imagePath = join(world.repo, 'public', 'images', 'sample-form-csrf.png');
      const commits = run(['rev-list', '--count', 'HEAD'], world.repo).trim();
      const entryBefore = readFileSync(entryPath, 'utf8');
      const imageBefore = [...readFileSync(imagePath)];

      const response = await POSTForm(
        context(
          formRequestWith(FORM_CSRF, updateEntries(), { image: png([1]), removeImage: true }),
          cookiesWith(TOKEN),
        ),
      );

      expect(response.status).toBe(303);
      const location = response.headers.get('location') ?? '';
      expect(location.startsWith('/admin/edit/case/sample-form-csrf?resume=')).toBe(true);
      const flash = takeFlash(new URL(location, 'http://localhost').searchParams.get('resume'));
      expect(flash?.errors.image).toContain('not both');
      // 已填内容退回表单，而不是被折成空表单 / 泛化的「表单不可读」页
      expect(flash?.values.title).toBe('Form CSRF case');
      expect(flash?.blocks.Definition).toBe('D');
      expect([...readFileSync(imagePath)]).toEqual(imageBefore);
      expect(readFileSync(entryPath, 'utf8')).toBe(entryBefore);
      expect(run(['rev-list', '--count', 'HEAD'], world.repo).trim()).toBe(commits);
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });

  it('remove + 0 字节空文件（有文件名）→ 同样明确失败，不静默成功', async () => {
    await inWorld(async (world) => {
      await POSTForm(
        context(
          formRequestWith(FORM_CSRF, createEntries, { image: png([9, 8, 7]) }),
          cookiesWith(TOKEN),
        ),
      );
      const imagePath = join(world.repo, 'public', 'images', 'sample-form-csrf.png');
      const commits = run(['rev-list', '--count', 'HEAD'], world.repo).trim();

      const response = await POSTForm(
        context(
          formRequestWith(FORM_CSRF, updateEntries(), {
            image: png([], 'empty.png'),
            removeImage: true,
          }),
          cookiesWith(TOKEN),
        ),
      );

      expect(response.status).toBe(303);
      const location = response.headers.get('location') ?? '';
      expect(location.startsWith('/admin/edit/case/sample-form-csrf?resume=')).toBe(true);
      const flash = takeFlash(new URL(location, 'http://localhost').searchParams.get('resume'));
      // 组合错误或 bad_image 都可以，唯独不能既不报错也不改图
      expect(flash?.errors.image ?? flash?.errors.form).toMatch(/not both|not empty/);
      expect(existsSync(imagePath)).toBe(true);
      expect(run(['rev-list', '--count', 'HEAD'], world.repo).trim()).toBe(commits);
      expect(run(['status', '--porcelain'], world.repo)).toBe('');
    });
  });
});
