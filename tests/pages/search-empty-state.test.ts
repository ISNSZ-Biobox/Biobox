import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import reactRenderer from '@astrojs/react/server.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '../../src/content-engine/types.ts';

// 工作树里的 content/ 至少有样例词条，无法用真实目录构造“空库”。这里只隔离取数层，
// 页面、Base 与空态分支本身都真实渲染。
const results = vi.hoisted(() => ({
  matches: [] as Entry[],
  closest: [] as Entry[],
}));

vi.mock('../../src/server/search.ts', () => ({
  searchEntries: () => results.matches,
  closestEntries: () => results.closest,
}));

import SearchPage from '../../src/pages/search.astro';

async function renderSearch(query: string): Promise<string> {
  const container = await AstroContainer.create();
  // Base 的搜索框与 Button 是 React 组件；容器默认不带渲染器，这里显式接入真实的 React SSR。
  container.addServerRenderer({ renderer: reactRenderer });
  const url = new URL('http://localhost/search');
  url.searchParams.set('q', query);
  return container.renderToString(SearchPage, {
    request: new Request(url),
    partial: false,
  });
}

beforeEach(() => {
  results.matches = [];
  results.closest = [];
});

describe('F-10：/search 空态不显示空的 Closest terms（真实 Astro 渲染）', () => {
  it('空库无匹配：不渲染 Closest terms，给出明确空态且保留出口', async () => {
    const html = await renderSearch('anything');

    expect(html).toContain('Nothing found for “anything”.');
    expect(html).not.toContain('Closest terms');
    expect(html).toContain('No terms to recommend yet.');
    expect(html).toContain('Clear');
    expect(html).toContain('Request a term');
  });

  it('有内容但无匹配：有相近词时才渲染 Closest terms', async () => {
    results.closest = [
      { title: 'Eutrophication' } as Entry,
      { title: 'Biodiversity' } as Entry,
    ];

    const html = await renderSearch('zzzz');

    expect(html).toContain('Closest terms: Eutrophication · Biodiversity');
    expect(html).not.toContain('No terms to recommend yet.');
  });
});
