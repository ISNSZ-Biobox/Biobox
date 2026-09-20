import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { APIContext, AstroCookies } from 'astro';
import { beforeEach, describe, expect, it } from 'vitest';
import { POST as loginPOST } from '../../src/pages/admin/api/login.ts';
import { POST as logoutPOST } from '../../src/pages/admin/api/logout.ts';
import {
  addUser,
  attemptsCount,
  createSession,
  findSession,
  hashToken,
  readSessions,
  resetAttempts,
} from '../../src/server/auth.ts';
import {
  CSRF_HEADER,
  CSRF_VALUE,
  MAX_LOGIN_BODY_BYTES,
  SESSION_COOKIE,
  currentSession,
  hasCsrfField,
} from '../../src/server/session.ts';

const PASSWORD = 'long-enough-password';
const LEGACY_TOKEN = 'legacy-session-token';

interface World {
  dataDir: string;
}

interface CookieJar {
  cookies: AstroCookies;
  setCalls: { name: string; value: string }[];
  deleted: string[];
}

/** 只为 /admin/api/login、/admin/api/logout 提供 cookies 的最小实现。 */
function cookieJar(token: string | null): CookieJar {
  const values = new Map<string, string>();
  if (token !== null) values.set(SESSION_COOKIE, token);
  const setCalls: { name: string; value: string }[] = [];
  const deleted: string[] = [];
  const cookies = {
    get: (name: string) => {
      const value = values.get(name);
      return value === undefined ? undefined : { value };
    },
    set: (name: string, value: string) => {
      values.set(name, value);
      setCalls.push({ name, value });
    },
    delete: (name: string) => {
      values.delete(name);
      deleted.push(name);
    },
  } as unknown as AstroCookies;
  return { cookies, setCalls, deleted };
}

async function inWorld<T>(body: (world: World) => Promise<T>): Promise<T> {
  const root = mkdtempSync(join(tmpdir(), 'biobox-auth-api-'));
  const original = process.cwd();
  // DATA_DIR 是相对路径 'data'：路由测试必须让进程 cwd 指向临时世界。
  process.chdir(root);
  try {
    return await body({ dataDir: join(root, 'data') });
  } finally {
    process.chdir(original);
  }
}

/** F-11：旧版 sessions.json 没有 csrfToken 字段（读到 null）。 */
function writeLegacySession(world: World, token: string): void {
  writeFileSync(
    join(world.dataDir, 'sessions.json'),
    JSON.stringify([
      {
        tokenHash: hashToken(token),
        username: 'david',
        createdAt: '2026-09-18T00:00:00.000Z',
        expiresAt: '2099-01-01T00:00:00.000Z',
      },
    ]),
    'utf8',
  );
}

function loginRequest(username: string, password: string): Request {
  return new Request('http://localhost/admin/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username, password }).toString(),
  });
}

const context = (request: Request, cookies: AstroCookies): APIContext =>
  ({ request, cookies, url: new URL(request.url) }) as unknown as APIContext;

beforeEach(() => {
  resetAttempts();
});

describe('POST /admin/api/login：请求体上限（F-13）', () => {
  it('合法的小表单照常登录 → 303 /admin，写入会话 cookie', async () => {
    await inWorld(async (world) => {
      await addUser(world.dataDir, 'david', PASSWORD, '');
      const jar = cookieJar(null);

      const response = await loginPOST(context(loginRequest('david', PASSWORD), jar.cookies));

      expect(response.status).toBe(303);
      expect(response.headers.get('location')).toBe('/admin');
      expect(jar.setCalls.map((call) => call.name)).toContain(SESSION_COOKIE);
      expect(readSessions(world.dataDir)).toHaveLength(1);
    });
  });

  it('没有 Content-Length 的超大流式 body → 413，且发生在解析与限流之前', async () => {
    await inWorld(async (world) => {
      await addUser(world.dataDir, 'david', PASSWORD, '');
      const jar = cookieJar(null);
      const request = new Request('http://localhost/admin/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `username=david&password=${'x'.repeat(MAX_LOGIN_BODY_BYTES + 1)}`,
      });

      const response = await loginPOST(context(request, jar.cookies));

      expect(response.status).toBe(413);
      expect(await response.json()).toEqual({ ok: false, code: 'payload_too_large' });
      expect(attemptsCount()).toBe(0);
      expect(existsSync(join(world.dataDir, 'sessions.json'))).toBe(false);
    });
  });

  it('Content-Length 声明超限 → 413（不读取/解析 body）', async () => {
    await inWorld(async (world) => {
      await addUser(world.dataDir, 'david', PASSWORD, '');
      const jar = cookieJar(null);
      const request = new Request('http://localhost/admin/api/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          'content-length': String(MAX_LOGIN_BODY_BYTES + 1),
        },
        body: 'username=david',
      });

      const response = await loginPOST(context(request, jar.cookies));

      expect(response.status).toBe(413);
      expect(await response.json()).toEqual({ ok: false, code: 'payload_too_large' });
      expect(attemptsCount()).toBe(0);
      expect(existsSync(join(world.dataDir, 'sessions.json'))).toBe(false);
    });
  });
});

describe('旧 session 恢复路径（F-11）', () => {
  it('currentSession 主动失效旧 session：返回 null、删除条目、清 cookie', async () => {
    await inWorld(async (world) => {
      await addUser(world.dataDir, 'david', PASSWORD, '');
      writeLegacySession(world, LEGACY_TOKEN);
      const jar = cookieJar(LEGACY_TOKEN);

      expect(currentSession(jar.cookies, world.dataDir)).toBeNull();

      expect(jar.deleted).toContain(SESSION_COOKIE);
      expect(readSessions(world.dataDir)).toHaveLength(0);
    });
  });

  it('旧 session 调 logout → 401 + 清 cookie，不再卡在 400 死锁', async () => {
    await inWorld(async (world) => {
      await addUser(world.dataDir, 'david', PASSWORD, '');
      writeLegacySession(world, LEGACY_TOKEN);
      const jar = cookieJar(LEGACY_TOKEN);
      const request = new Request('http://localhost/admin/api/logout', { method: 'POST' });

      const response = await logoutPOST(context(request, jar.cookies));

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ ok: false, code: 'unauthenticated' });
      expect(jar.deleted).toContain(SESSION_COOKIE);
      expect(readSessions(world.dataDir)).toHaveLength(0);
    });
  });

  it('旧 session 的 csrfToken=null 不会通过表单 CSRF 校验（失败关闭不降级）', async () => {
    await inWorld(async (world) => {
      await addUser(world.dataDir, 'david', PASSWORD, '');
      writeLegacySession(world, LEGACY_TOKEN);
      const legacy = readSessions(world.dataDir)[0];
      expect(legacy?.csrfToken).toBeNull();

      for (const value of [CSRF_VALUE, '', 'anything']) {
        const form = new FormData();
        form.set('_csrf', value);
        expect(hasCsrfField(form, legacy ?? null)).toBe(false);
      }
    });
  });

  it('浏览器带着旧 cookie 仍能重新登录；新 cookie 的会话可用', async () => {
    await inWorld(async (world) => {
      await addUser(world.dataDir, 'david', PASSWORD, '');
      writeLegacySession(world, LEGACY_TOKEN);
      const jar = cookieJar(LEGACY_TOKEN);

      const response = await loginPOST(context(loginRequest('david', PASSWORD), jar.cookies));

      expect(response.status).toBe(303);
      const setCall = jar.setCalls.find((call) => call.name === SESSION_COOKIE);
      expect(setCall).toBeDefined();
      expect(setCall?.value).not.toBe(LEGACY_TOKEN);
      expect(findSession(world.dataDir, setCall?.value ?? '')?.username).toBe('david');
    });
  });
});

describe('POST /admin/api/logout：正常会话的 CSRF 仍必须成立', () => {
  it('有会话但缺 CSRF → 400 missing_csrf，会话保留', async () => {
    await inWorld(async (world) => {
      await addUser(world.dataDir, 'david', PASSWORD, '');
      const { token } = createSession(world.dataDir, 'david');
      const jar = cookieJar(token);
      const request = new Request('http://localhost/admin/api/logout', { method: 'POST' });

      const response = await logoutPOST(context(request, jar.cookies));

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ ok: false, code: 'missing_csrf' });
      expect(findSession(world.dataDir, token)).not.toBeNull();
    });
  });

  it('会话 + CSRF 头 → 200，删除会话并清 cookie', async () => {
    await inWorld(async (world) => {
      await addUser(world.dataDir, 'david', PASSWORD, '');
      const { token } = createSession(world.dataDir, 'david');
      const jar = cookieJar(token);
      const request = new Request('http://localhost/admin/api/logout', {
        method: 'POST',
        headers: { [CSRF_HEADER]: CSRF_VALUE, accept: 'application/json' },
      });

      const response = await logoutPOST(context(request, jar.cookies));

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, csrf: CSRF_VALUE });
      expect(findSession(world.dataDir, token)).toBeNull();
      expect(jar.deleted).toContain(SESSION_COOKIE);
    });
  });
});
