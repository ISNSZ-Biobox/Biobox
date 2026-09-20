import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { APIContext, AstroCookies } from 'astro';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { ContainerRenderOptions } from 'astro/container';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { KINDS } from '../../src/content-engine/types.ts';
import AdminIndexPage from '../../src/pages/admin/index.astro';
import EditEntryPage from '../../src/pages/admin/edit/[kind]/[slug].astro';
import NewKindPage from '../../src/pages/admin/new/[kind].astro';
import NewIndexPage from '../../src/pages/admin/new/index.astro';
import { POST as postSaveForm } from '../../src/pages/admin/save.ts';
import { hashToken } from '../../src/server/auth.ts';
import { SESSION_COOKIE } from '../../src/server/session.ts';
import { FIXTURE_CASE_SLUG, makeFixtureWorld } from '../fixtures/content.ts';

// F-16：这里走真实 Astro 路由文件（container 渲染），不再只测 EntryForm 组件：
// 未登录保护、五种 /admin/new/[kind]、编辑页 404/回显，以及 HTML POST 303 → flash → GET 闭环。

const TOKEN = 'route-render-session-token';
const CSRF = 'route-render-csrf-token';

const world = makeFixtureWorld();
mkdirSync(join(world.root, 'data'), { recursive: true });
writeFileSync(
  join(world.root, 'data', 'sessions.json'),
  JSON.stringify([
    {
      tokenHash: hashToken(TOKEN),
      username: 'alice',
      csrfToken: CSRF,
      createdAt: '2026-09-18T00:00:00.000Z',
      expiresAt: '2099-01-01T00:00:00.000Z',
    },
  ]),
  'utf8',
);

const originalCwd = process.cwd();

beforeAll(() => {
  process.chdir(world.root);
});

afterAll(() => {
  process.chdir(originalCwd);
});

function requestFor(path: string, authed: boolean): Request {
  const headers: Record<string, string> = {};
  if (authed) headers.cookie = `${SESSION_COOKIE}=${TOKEN}`;
  return new Request(`http://localhost${path}`, { headers });
}

async function render(
  page: AstroComponentFactory,
  path: string,
  options: ContainerRenderOptions = {},
  authed = true,
): Promise<Response> {
  const container = await AstroContainer.create();
  return container.renderToResponse(page, {
    request: requestFor(path, authed),
    partial: false,
    ...options,
  });
}

describe('后台路由的真实鉴权：未登录 → 302 /admin/login', () => {
  it('/admin 未登录 → 302 登录页且 no-store', async () => {
    const response = await render(AdminIndexPage, '/admin', {}, false);

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin/login');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('/admin/new 未登录 → 302 登录页', async () => {
    const response = await render(NewIndexPage, '/admin/new', {}, false);

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin/login');
  });

  it('/admin/new/[kind] 未登录 → 302 登录页，且不渲染表单', async () => {
    const response = await render(
      NewKindPage,
      '/admin/new/case',
      { params: { kind: 'case' } },
      false,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin/login');
    expect(await response.text()).not.toContain('name="kind"');
  });

  it('/admin/edit/[kind]/[slug] 未登录 → 302 登录页', async () => {
    const response = await render(
      EditEntryPage,
      `/admin/edit/case/${FIXTURE_CASE_SLUG}`,
      { params: { kind: 'case', slug: FIXTURE_CASE_SLUG } },
      false,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin/login');
  });
});

describe('五种新建路由（真实渲染）', () => {
  it('/admin/new 已登录 → 200 并列出五种 kind 的入口', async () => {
    const response = await render(NewIndexPage, '/admin/new');

    expect(response.status).toBe(200);
    const html = await response.text();
    for (const kind of KINDS) expect(html).toContain(`/admin/new/${kind}`);
  });

  it.each(KINDS)('/admin/new/%s 已登录 → 200，kind 隐藏字段与 enctype 正确', async (kind) => {
    const response = await render(NewKindPage, `/admin/new/${kind}`, { params: { kind } });

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toMatch(new RegExp(`<input[^>]*name="kind"[^>]*value="${kind}"`));
    expect(html).toContain('enctype="multipart/form-data"');
    expect(html).toContain(`value="${CSRF}"`);
    expect(html).toContain(`New ${kind}`);
  });

  it('/admin/new/unknown 已登录 → 404，不伪装成默认 kind', async () => {
    const response = await render(NewKindPage, '/admin/new/unknown', {
      params: { kind: 'unknown' },
    });

    expect(response.status).toBe(404);
  });
});

describe('编辑路由（真实渲染）', () => {
  it('已登录 /admin/edit/case/<fixture> → 200 并回显条目', async () => {
    const response = await render(EditEntryPage, `/admin/edit/case/${FIXTURE_CASE_SLUG}`, {
      params: { kind: 'case', slug: FIXTURE_CASE_SLUG },
    });

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('Sample Title');
    expect(html).toMatch(/<input[^>]*name="kind"[^>]*value="case"/);
    expect(html).toContain('enctype="multipart/form-data"');
  });

  it('已登录但 slug 不存在 → 404 且提示 Entry not found', async () => {
    const response = await render(EditEntryPage, '/admin/edit/case/ghost-entry', {
      params: { kind: 'case', slug: 'ghost-entry' },
    });

    expect(response.status).toBe(404);
    expect(await response.text()).toContain('Entry not found');
  });
});

describe('HTML 表单 PRG 闭环：303 → flash → GET 回显', () => {
  function sessionCookies(): AstroCookies {
    return {
      get: (name: string) => (name === SESSION_COOKIE ? { value: TOKEN } : undefined),
    } as unknown as AstroCookies;
  }

  // 故意缺 title：校验失败走失败 PRG，不触碰写回层。
  function failedFormRequest(): Request {
    const form = new FormData();
    form.append('_csrf', CSRF);
    form.append('intent', 'create');
    form.append('kind', 'case');
    form.append('slug', 'sample-prg-echo');
    form.append('level', 'BOTH');
    form.append('units', 'unit-placeholder');
    form.append('tags', 'ecology');
    form.append('sources', 'Fixture source | https://example.com/source');
    form.append('exampleQ.question', 'Why?');
    form.append('exampleQ.answer', 'Because.');
    form.append('Definition', 'Kept definition text.');
    form.append('Diagram', 'D');
    return new Request('http://localhost/admin/save', { method: 'POST', body: form });
  }

  it('POST 失败 → 303 ?resume=…，随后 GET 页面回显错误、输入与正文', async () => {
    const posted = await postSaveForm({
      request: failedFormRequest(),
      cookies: sessionCookies(),
    } as unknown as APIContext);

    expect(posted.status).toBe(303);
    const location = posted.headers.get('location') ?? '';
    expect(location.startsWith('/admin/new/case?resume=')).toBe(true);
    const resume = new URL(location, 'http://localhost').searchParams.get('resume');
    expect(resume).not.toBeNull();

    const page = await render(NewKindPage, `/admin/new/case?resume=${resume}`, {
      params: { kind: 'case' },
    });

    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Title is required.');
    expect(html).toContain('sample-prg-echo');
    expect(html).toContain('Kept definition text.');
  });

  // 编辑页同样走失败 PRG：entry 存在但缺 title，回显错误与正文。
  function failedEditFormRequest(): Request {
    const form = new FormData();
    form.append('_csrf', CSRF);
    form.append('intent', 'update');
    form.append('kind', 'case');
    form.append('slug', FIXTURE_CASE_SLUG);
    form.append('level', 'BOTH');
    form.append('units', 'unit-placeholder');
    form.append('tags', 'ecology');
    form.append('sources', 'Fixture source | https://example.com/source');
    form.append('exampleQ.question', 'Why?');
    form.append('exampleQ.answer', 'Because.');
    form.append('Definition', 'Edited definition text.');
    return new Request('http://localhost/admin/save', { method: 'POST', body: form });
  }

  it('编辑页 POST 失败 → 303 回 /admin/edit/… ?resume=…，GET 回显错误与正文', async () => {
    const posted = await postSaveForm({
      request: failedEditFormRequest(),
      cookies: sessionCookies(),
    } as unknown as APIContext);

    expect(posted.status).toBe(303);
    const location = posted.headers.get('location') ?? '';
    expect(location.startsWith(`/admin/edit/case/${FIXTURE_CASE_SLUG}?resume=`)).toBe(true);
    const resume = new URL(location, 'http://localhost').searchParams.get('resume');
    expect(resume).not.toBeNull();

    const page = await render(
      EditEntryPage,
      `/admin/edit/case/${FIXTURE_CASE_SLUG}?resume=${resume}`,
      { params: { kind: 'case', slug: FIXTURE_CASE_SLUG } },
    );

    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Title is required.');
    expect(html).toContain('Edited definition text.');
  });

  it('POST 未登录 → 303 /admin/login，不生成 flash', async () => {
    const request = new Request('http://localhost/admin/save', { method: 'POST', body: new FormData() });
    const response = await postSaveForm({
      request,
      cookies: { get: () => undefined } as unknown as AstroCookies,
    } as unknown as APIContext);

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/admin/login');
  });
});
