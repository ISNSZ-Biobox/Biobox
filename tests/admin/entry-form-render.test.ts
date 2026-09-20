import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import { buildOptions } from '../../src/admin/fields.ts';
import { KINDS, type Kind } from '../../src/content-engine/types.ts';
import EntryForm from '../../src/components/admin/EntryForm.astro';
import { reference } from '../helpers.ts';

const options = buildOptions(reference(), null);

async function renderForm(
  kind: Kind,
  values: Record<string, unknown> = {},
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const container = await AstroContainer.create();
  return container.renderToString(EntryForm, {
    props: {
      kind,
      intent: 'create',
      action: '/admin/save',
      csrf: 'test-csrf-token',
      values,
      errors: {},
      blocks: {},
      options,
      currentImage: null,
      ...overrides,
    },
  });
}

/** 取出 removeImage 复选框的完整标签，用于断言 checked 是否渲染。 */
function removeImageTag(html: string): string {
  return html.match(/<input[^>]*name="removeImage"[^>]*>/)?.[0] ?? '';
}

/** 从渲染出的 HTML 里取出 kind 隐藏字段的值。 */
function kindValue(html: string): string | null {
  const match = html.match(/<input[^>]*name="kind"[^>]*value="([^"]*)"/);
  return match?.[1] ?? null;
}

describe('新增表单的 kind 隐藏字段（真实 Astro 渲染）', () => {
  // 这是 P0 的回归守卫：/admin/new/{kind} 的真实表单必须把路由决定的 kind 提交上去。
  // 新增页的 values 本来就是空的，一旦渲染器改回从 values 取值，这里立刻变红。
  it.each(KINDS)('新增 %s：values 为空时 kind 仍等于路由的 kind', async (kind) => {
    const html = await renderForm(kind);
    expect(
      kindValue(html),
      `/admin/new/${kind} 渲染出的 kind 隐藏字段必须是 ${kind}`,
    ).toBe(kind);
  });

  it('五种 kind 的渲染结果互不相同（防止全部渲染成同一个值）', async () => {
    const rendered = await Promise.all(KINDS.map((kind) => renderForm(kind)));
    expect(rendered.map(kindValue)).toEqual([...KINDS]);
    expect(new Set(rendered).size).toBe(KINDS.length);
  });

  it('kind prop 优先于 values（编辑页 values 里也有 kind，不能反过来覆盖 prop）', async () => {
    const html = await renderForm('molecule', { kind: 'case' });
    expect(kindValue(html)).toBe('molecule');
  });

  it('失败回填时也不会吞掉 kind（values 有其它字段）', async () => {
    const html = await renderForm('help', { title: '回填的标题', order: 3 });
    expect(kindValue(html)).toBe('help');
    expect(html, '其它回填值应照常渲染').toContain('回填的标题');
  });
});

// I1 后续：remove-only + 其它字段错误经 PRG + flash 回到编辑页时，复选框必须保持勾选，
// 否则用户改完错误再提交会静默保留图片。默认（没有失败回填）仍不勾选，正常编辑行为不变。
describe('失败回填：移除图片意图（I1 后续）', () => {
  it('removeImage=true 且有当前图片 → 复选框渲染为 checked', async () => {
    const html = await renderForm(
      'case',
      {},
      { currentImage: 'sample-photo.png', removeImage: true },
    );

    const tag = removeImageTag(html);
    expect(tag).toContain('name="removeImage"');
    expect(tag).toContain('checked');
    expect(html).toContain('sample-photo.png');
  });

  it('默认没有失败回填 → 复选框渲染但不带 checked', async () => {
    const html = await renderForm('case', {}, { currentImage: 'sample-photo.png' });

    const tag = removeImageTag(html);
    expect(tag).toContain('name="removeImage"');
    expect(tag).not.toContain('checked');
  });
});
