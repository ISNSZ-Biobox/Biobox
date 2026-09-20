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

import NewEntryPage from '../../src/pages/admin/new/[kind].astro';

async function renderNewPage(kind: string): Promise<{ status: number; html: string }> {
  const container = await AstroContainer.create();
  const response = await container.renderToResponse(NewEntryPage, {
    params: { kind },
    request: new Request(`http://localhost/admin/new/${kind}`),
    partial: false,
  });
  return { status: response.status, html: await response.text() };
}

describe('F-20：/admin/new/{kind} 未知 kind 渲染可操作 404（真实 Astro 渲染）', () => {
  it('未知 kind → 404 HTML：文档标题 + h1 + 返回新建列表，不是裸文本', async () => {
    const { status, html } = await renderNewPage('nonsense');

    expect(status).toBe(404);
    expect(html).toContain('<title>Unknown kind · Biobox</title>');
    expect(html).toMatch(/<h1[^>]*>[\s\S]*?Unknown entry kind “nonsense”/);
    expect(html).toContain('href="/admin/new"');
    expect(html).not.toContain('Unknown kind</h1>');
    expect(html).not.toContain('enctype="multipart/form-data"');
  });

  it('合法 kind 仍照常渲染新建表单（状态 200）', async () => {
    const { status, html } = await renderNewPage('case');

    expect(status).toBe(200);
    expect(html).toContain('New case');
    expect(html).toContain('enctype="multipart/form-data"');
  });
});
