import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it, vi } from 'vitest';

// 页面在 frontmatter 里挡未登录访问；这里只关心渲染，不关心会话来源。
vi.mock('../../src/server/session.ts', () => ({
  currentSession: () => ({
    tokenHash: 'test-token-hash',
    username: 'tester',
    csrfToken: 'test-csrf-token',
    createdAt: '2026-09-18T00:00:00.000Z',
    expiresAt: '2099-01-01T00:00:00.000Z',
  }),
}));

import { buildOptions } from '../../src/admin/fields.ts';
import { putFlash } from '../../src/admin/flash.ts';
import { KINDS, type Kind } from '../../src/content-engine/types.ts';
import EntryForm from '../../src/components/admin/EntryForm.astro';
import NewEntryPage from '../../src/pages/admin/new/[kind].astro';
import { reference } from '../helpers.ts';

/** 取出指定 select 的完整 HTML；字段没渲染时返回 null。 */
function selectBlock(html: string, name: string): string | null {
  const match = html.match(new RegExp(`<select[^>]*name="${name}"[\\s\\S]*?</select>`));
  return match?.[0] ?? null;
}

/** 真实渲染 /admin/new/{kind}；resume 是失败回填用的 flash token。 */
async function renderNewPage(kind: Kind, resume?: string): Promise<string> {
  const container = await AstroContainer.create();
  const url = new URL(`http://localhost/admin/new/${kind}`);
  if (resume !== undefined) url.searchParams.set('resume', resume);

  return container.renderToString(NewEntryPage, {
    params: { kind },
    request: new Request(url),
    partial: false,
  });
}

function flashToken(
  values: Record<string, unknown>,
  errors: Record<string, string> = {},
  blocks: Record<string, string> = {},
): string {
  return putFlash({ values, errors, blocks, currentImage: null });
}

async function renderForm(
  kind: Kind,
  values: Record<string, unknown>,
  errors: Record<string, string>,
  options = buildOptions(reference(), null),
): Promise<string> {
  const container = await AstroContainer.create();
  return container.renderToString(EntryForm, {
    props: {
      kind,
      intent: 'create',
      action: '/admin/save',
      csrf: 'test-csrf-token',
      values,
      errors,
      blocks: {},
      options,
      currentImage: null,
    },
  });
}

describe('F-02：/admin/new/molecule 的 subtype 级联在无 JS 下闭环（真实 Astro 渲染）', () => {
  it('首次打开没有 type：不渲染 subtype 控件', async () => {
    const html = await renderNewPage('molecule');

    expect(selectBlock(html, 'subtype')).toBeNull();
    expect(html).not.toContain('name="subtype"');
  });

  it.each(['carb', 'protein'])('失败回填 type=%s（无 subtypes）：仍然不渲染 subtype', async (type) => {
    const html = await renderNewPage('molecule', flashToken({ kind: 'molecule', type }));

    expect(html).toContain(`value="${type}"`);
    expect(selectBlock(html, 'subtype')).toBeNull();
  });

  it('失败回填 type=lipid：渲染 subtype 下拉，选项来自 taxonomy 且回填值被选中', async () => {
    const html = await renderNewPage(
      'molecule',
      flashToken({ kind: 'molecule', type: 'lipid', subtype: 'steroid', title: 'Lipids' }),
    );

    const select = selectBlock(html, 'subtype');
    expect(select, '回填 type=lipid 后必须出现 subtype 控件').not.toBeNull();
    expect(select).toContain('value="phospholipid"');
    expect(select).toContain('value="steroid"');
    expect(select).toMatch(/<option value="steroid"[^>]*selected/);
    // type 选择框本身也要回显选中值，否则用户看不到自己选的是 lipid。
    expect(selectBlock(html, 'type')).toMatch(/<option value="lipid"[^>]*selected/);
  });

  it('失败回填 subtype 错误：即使 subtype 被过滤掉（carb）错误也必须在表单里可见', async () => {
    const html = await renderNewPage(
      'molecule',
      flashToken(
        { kind: 'molecule', type: 'carb', title: 'Carbs' },
        { subtype: 'Subtype could not be accepted.' },
      ),
    );

    expect(selectBlock(html, 'subtype')).toBeNull();
    expect(html).toContain('Subtype could not be accepted.');
  });

  it('失败回填 subtype 错误：type=lipid 时错误与控件同时出现', async () => {
    const html = await renderNewPage(
      'molecule',
      flashToken(
        { kind: 'molecule', type: 'lipid' },
        { subtype: 'Subtype could not be accepted.' },
      ),
    );

    expect(selectBlock(html, 'subtype')).not.toBeNull();
    expect(html).toContain('Subtype could not be accepted.');
  });

  it('保留表单协议：kind 隐藏字段、enctype、CSRF、字段值与正文回显', async () => {
    const html = await renderNewPage(
      'molecule',
      flashToken(
        { kind: 'molecule', title: 'Kept title', type: 'case' },
        {},
        { Definition: 'Kept definition body' },
      ),
    );

    expect(html).toMatch(/<input[^>]*name="kind"[^>]*value="molecule"/);
    expect(html).toContain('enctype="multipart/form-data"');
    expect(html).toMatch(/<input[^>]*name="_csrf"[^>]*value="test-csrf-token"/);
    expect(html).toContain('Kept title');
    expect(html).toContain('Kept definition body');
  });

  it.each(KINDS)('其它 kind 的新建页照常渲染（%s）', async (kind) => {
    const html = await renderNewPage(kind);

    expect(html).toMatch(new RegExp(`<input[^>]*name="kind"[^>]*value="${kind}"`));
    expect(selectBlock(html, 'subtype')).toBeNull();
  });
});

describe('F-02：EntryForm 不吞掉被过滤字段的错误', () => {
  it('subtype 无选项时不渲染控件，但错误仍在表单顶层可见', async () => {
    const html = await renderForm(
      'molecule',
      { kind: 'molecule', type: 'carb' },
      { subtype: 'Subtype could not be accepted.' },
      buildOptions(reference(), 'carb'),
    );

    expect(selectBlock(html, 'subtype')).toBeNull();
    expect(html).toContain('Subtype could not be accepted.');
    expect(html).toMatch(/<p[^>]*data-orphaned-error[^>]*>[\s\S]*Subtype could not be accepted\./);
  });

  it('subtype 有选项时控件出现且错误照常内联渲染', async () => {
    const html = await renderForm(
      'molecule',
      { kind: 'molecule', type: 'lipid' },
      { subtype: 'Subtype could not be accepted.' },
      buildOptions(reference(), 'lipid'),
    );

    expect(selectBlock(html, 'subtype')).toContain('value="phospholipid"');
    expect(html).toContain('Subtype could not be accepted.');
    // 字段自己渲染了控件，就不该再在顶层重复一遍。
    expect(html).not.toContain('data-orphaned-error');
  });

  it('可控字段的错误不会被搬到顶层（避免重复）', async () => {
    const html = await renderForm(
      'molecule',
      { kind: 'molecule' },
      { title: 'Title is required.' },
      buildOptions(reference(), null),
    );

    expect(html).toContain('Title is required.');
    expect(html).not.toContain('data-orphaned-error');
  });
});
