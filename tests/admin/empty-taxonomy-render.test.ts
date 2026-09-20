import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// 页面 frontmatter 会挡未登录访问；这里只关心渲染结果，会话来源用 mock（与其它 admin 渲染测试一致）。
vi.mock('../../src/server/session.ts', () => ({
  currentSession: () => ({
    tokenHash: 'test-token-hash',
    username: 'tester',
    csrfToken: 'test-csrf-token',
    createdAt: '2026-09-18T00:00:00.000Z',
    expiresAt: '2099-01-01T00:00:00.000Z',
  }),
}));

import { TERM_KINDS, type Kind } from '../../src/content-engine/types.ts';
import EditEntryPage from '../../src/pages/admin/edit/[kind]/[slug].astro';
import NewEntryPage from '../../src/pages/admin/new/[kind].astro';
import { FIXTURE_SLUGS, fixtureFiles, makeFixtureWorld } from '../fixtures/content.ts';

// F-05 / F-07：缺失 taxonomy.json 或八个数组全空时，term kind（molecule/concept/case）的新建/编辑
// 页不能渲染成看似可提交的空表单，必须给出「先配置 content/taxonomy.json」的提示与回 admin 入口；
// resource/help 不依赖这些分类值，表单行为保持不变。完整 taxonomy 下所有表单照旧。

const EMPTY_TAXONOMY = JSON.stringify({
  units: [],
  moleculeTypes: [],
  functions: [],
  conceptCategories: [],
  tags: [],
  levels: [],
  resourceKinds: [],
  classes: [],
});

const NOTICE = 'data-taxonomy-required';
const FORM = 'enctype="multipart/form-data"';

const emptyTaxonomyRoot = (() => {
  const files = fixtureFiles();
  files['taxonomy.json'] = EMPTY_TAXONOMY;
  return makeFixtureWorld(files).root;
})();

const missingTaxonomyRoot = (() => {
  const files = fixtureFiles();
  delete files['taxonomy.json'];
  return makeFixtureWorld(files).root;
})();

/** fixture taxonomy（与仓库 content/taxonomy.json 同构且非空）的完整世界。 */
const fullTaxonomyRoot = makeFixtureWorld().root;

const originalCwd = process.cwd();

interface Rendered {
  status: number;
  html: string;
}

async function render(
  page: AstroComponentFactory,
  path: string,
  params: Record<string, string>,
): Promise<Rendered> {
  const container = await AstroContainer.create();
  const response = await container.renderToResponse(page, {
    request: new Request(`http://localhost${path}`),
    params,
    partial: false,
  });
  return { status: response.status, html: await response.text() };
}

function renderNew(kind: string): Promise<Rendered> {
  return render(NewEntryPage, `/admin/new/${kind}`, { kind });
}

function renderEdit(kind: Kind, slug: string): Promise<Rendered> {
  return render(EditEntryPage, `/admin/edit/${kind}/${slug}`, { kind, slug });
}

describe('合法空 taxonomy（八个数组全空）：term 编辑端显示提示而不是空表单', () => {
  beforeAll(() => process.chdir(emptyTaxonomyRoot));
  afterAll(() => process.chdir(originalCwd));

  it.each(TERM_KINDS)('/admin/new/%s → 提示 + 回 admin 入口，无表单', async (kind) => {
    const { status, html } = await renderNew(kind);

    expect(status).toBe(200);
    expect(html).toContain(NOTICE);
    expect(html).toContain('Configure the taxonomy first');
    expect(html).toContain('content/taxonomy.json');
    expect(html).toContain('Owner');
    expect(html).toContain('href="/admin"');
    expect(html).toContain(`New ${kind}`);
    expect(html).not.toContain(FORM);
    expect(html).not.toContain('name="kind"');
    expect(html).not.toContain('name="units"');
    expect(html).not.toContain('Create entry');
  });

  it.each(TERM_KINDS)('/admin/edit/%s/<fixture> → 提示而不是空表单', async (kind) => {
    const { status, html } = await renderEdit(kind, FIXTURE_SLUGS[kind]);

    expect(status).toBe(200);
    expect(html).toContain(NOTICE);
    expect(html).toContain('content/taxonomy.json');
    expect(html).toContain('href="/admin"');
    expect(html).not.toContain(FORM);
    expect(html).not.toContain('name="kind"');
    expect(html).not.toContain('Save changes');
  });

  it.each(['resource', 'help'] as const)('/admin/new/%s 不依赖分类值，仍渲染表单', async (kind) => {
    const { status, html } = await renderNew(kind);

    expect(status).toBe(200);
    expect(html).toContain(FORM);
    expect(html).toMatch(new RegExp(`<input[^>]*name="kind"[^>]*value="${kind}"`));
    expect(html).not.toContain(NOTICE);
  });

  it('空 taxonomy 下 resource / help 的字段照常出现', async () => {
    expect((await renderNew('resource')).html).toContain('name="url"');
    expect((await renderNew('help')).html).toContain('name="order"');
  });

  it('/admin/new/unknown 仍是 404，不因空 taxonomy 变成提示页', async () => {
    const { status, html } = await renderNew('unknown');

    expect(status).toBe(404);
    expect(html).toContain('Unknown entry kind');
    expect(html).not.toContain(NOTICE);
  });
});

describe('缺失 taxonomy.json：term 编辑端同样显示提示', () => {
  beforeAll(() => process.chdir(missingTaxonomyRoot));
  afterAll(() => process.chdir(originalCwd));

  it.each(TERM_KINDS)('/admin/new/%s → 提示，无表单', async (kind) => {
    const { status, html } = await renderNew(kind);

    expect(status).toBe(200);
    expect(html).toContain(NOTICE);
    expect(html).toContain('content/taxonomy.json');
    expect(html).not.toContain(FORM);
    expect(html).not.toContain('name="kind"');
  });

  it('/admin/edit/molecule/<fixture> → 提示，无表单', async () => {
    const { status, html } = await renderEdit('molecule', FIXTURE_SLUGS.molecule);

    expect(status).toBe(200);
    expect(html).toContain(NOTICE);
    expect(html).not.toContain(FORM);
  });

  it.each(['resource', 'help'] as const)('/admin/new/%s 仍渲染表单', async (kind) => {
    const { status, html } = await renderNew(kind);

    expect(status).toBe(200);
    expect(html).toContain(FORM);
    expect(html).not.toContain(NOTICE);
  });
});

describe('仓库真实 content/taxonomy.json：完整分类表行为不变', () => {
  it('当前 cwd 已恢复为仓库根', () => {
    expect(process.cwd()).toBe(originalCwd);
  });

  it.each(['molecule', 'case'] as const)('/admin/new/%s → 仍渲染表单，无提示', async (kind) => {
    const { status, html } = await renderNew(kind);

    expect(status).toBe(200);
    expect(html).toContain(FORM);
    expect(html).toMatch(new RegExp(`<input[^>]*name="kind"[^>]*value="${kind}"`));
    expect(html).not.toContain(NOTICE);
  });

  it('/admin/new/molecule 的 type 选项来自真实 taxonomy', async () => {
    const { html } = await renderNew('molecule');

    expect(html).toContain('value="lipid"');
    expect(html).toContain('value="carb"');
  });
});

describe('完整 taxonomy fixture：term 编辑表单行为不变', () => {
  beforeAll(() => process.chdir(fullTaxonomyRoot));
  afterAll(() => process.chdir(originalCwd));

  it.each(TERM_KINDS)('/admin/edit/%s/<fixture> → 仍渲染表单，无提示', async (kind) => {
    const { status, html } = await renderEdit(kind, FIXTURE_SLUGS[kind]);

    expect(status).toBe(200);
    expect(html).toContain(FORM);
    expect(html).not.toContain(NOTICE);
  });
});
