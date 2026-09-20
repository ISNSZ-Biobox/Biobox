import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import { entriesOfKind } from '../../src/server/content.ts';
import CaseStudyPage from '../../src/pages/case-studies/[slug].astro';
import ConceptPage from '../../src/pages/concepts/[slug].astro';
import MoleculePage from '../../src/pages/molecules/[slug].astro';

async function renderDetail(
  page: typeof MoleculePage,
  segment: string,
  slug: string,
): Promise<{ status: number; html: string }> {
  const container = await AstroContainer.create();
  const response = await container.renderToResponse(page, {
    params: { slug },
    request: new Request(`http://localhost/${segment}/${slug}`),
    partial: false,
  });
  return { status: response.status, html: await response.text() };
}

describe('F-20：公开详情页 404 返回完整 HTML（真实 Astro 渲染）', () => {
  it('molecule 不存在 → 404 + 文档标题 + h1 + 返回 All', async () => {
    const { status, html } = await renderDetail(MoleculePage, 'molecules', 'missing-molecule');

    expect(status).toBe(404);
    expect(html).toContain('<title>Not found · Biobox</title>');
    expect(html).toMatch(/<h1[^>]*>[\s\S]*?No molecule at “missing-molecule”/);
    expect(html).toContain('href="/all"');
  });

  it('concept 不存在 → 404 + 文档标题 + h1 + 返回 All', async () => {
    const { status, html } = await renderDetail(ConceptPage, 'concepts', 'missing-concept');

    expect(status).toBe(404);
    expect(html).toContain('<title>Not found · Biobox</title>');
    expect(html).toMatch(/<h1[^>]*>[\s\S]*?No concept at “missing-concept”/);
    expect(html).toContain('href="/all"');
  });

  it('case 不存在 → 404 + 文档标题 + h1 + 返回 All（与既有行为一致）', async () => {
    const { status, html } = await renderDetail(CaseStudyPage, 'case-studies', 'missing-case');

    expect(status).toBe(404);
    expect(html).toContain('<title>Not found · Biobox</title>');
    expect(html).toMatch(/<h1[^>]*>[\s\S]*?No case study at “missing-case”/);
    expect(html).toContain('href="/all"');
  });

  it('存在的词条仍返回 200 并渲染详情（空库时跳过该守卫）', async () => {
    const sample = entriesOfKind('molecule')[0];
    if (sample === undefined) return;

    const { status, html } = await renderDetail(MoleculePage, 'molecules', sample.slug);

    expect(status).toBe(200);
    expect(html).toContain(sample.title);
  });
});
