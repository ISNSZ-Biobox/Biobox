import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import reactRenderer from '@astrojs/react/server.js';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { KINDS } from '../../src/content-engine/types.ts';
import AllPage from '../../src/pages/all.astro';
import CaseStudiesPage from '../../src/pages/case-studies.astro';
import IndexPage from '../../src/pages/index.astro';
import ResourcesPage from '../../src/pages/resources.astro';
import SearchPage from '../../src/pages/search.astro';
import SupportPage from '../../src/pages/support.astro';

// 空白系统（Epic）：五个 kind 目录为空且没有 taxonomy.json 时，公开页面必须仍渲染
// 空态，而不是让 loadRepository / 搜索索引把页面打成白屏或 500。

const root = mkdtempSync(join(tmpdir(), 'biobox-empty-pages-'));
for (const kind of KINDS) mkdirSync(join(root, 'content', kind), { recursive: true });

const originalCwd = process.cwd();

beforeAll(() => {
  process.chdir(root);
});

afterAll(() => {
  process.chdir(originalCwd);
});

async function makeContainer(): Promise<AstroContainer> {
  const container = await AstroContainer.create();
  container.addServerRenderer({ renderer: reactRenderer });
  return container;
}

async function renderPage(
  page: AstroComponentFactory,
  path: string,
): Promise<{ status: number; html: string }> {
  const container = await makeContainer();
  const response = await container.renderToResponse(page, {
    request: new Request(`http://localhost${path}`),
    partial: false,
  });
  return { status: response.status, html: await response.text() };
}

describe('空内容仓库下的公开页面（无白屏）', () => {
  it('/ → 200，渲染首页入口', async () => {
    const { status, html } = await renderPage(IndexPage, '/');

    expect(status).toBe(200);
    expect(html).toContain('A quick review library for IB DP Biology.');
  });

  it('/all → 200，渲染空态而不是空白列表', async () => {
    const { status, html } = await renderPage(AllPage, '/all');

    expect(status).toBe(200);
    expect(html).toContain('Nothing here yet');
    expect(html).toContain('Every term in the syllabus will live here.');
    expect(html).toContain('0 terms');
  });

  it('/case-studies → 200，渲染空态文案', async () => {
    const { status, html } = await renderPage(CaseStudiesPage, '/case-studies');

    expect(status).toBe(200);
    expect(html).toContain('Case studies are the real examples exam questions ask about.');
  });

  it('/resources → 200，三组资源各自空态', async () => {
    const { status, html } = await renderPage(ResourcesPage, '/resources');

    expect(status).toBe(200);
    expect(html).toContain('Books');
    expect(html).toContain('Practice Questions');
    expect(html).toContain('Articles');
    expect(html.match(/Nothing here yet\./g)).toHaveLength(3);
  });

  it('/support → 200，帮助区渲染空态', async () => {
    const { status, html } = await renderPage(SupportPage, '/support');

    expect(status).toBe(200);
    expect(html).toContain('Answers to common questions will appear here.');
  });
});

describe('空索引下的搜索页（无白屏）', () => {
  it('/search → 200，起始态可渲染', async () => {
    const { status, html } = await renderPage(SearchPage, '/search');

    expect(status).toBe(200);
    expect(html).toContain('Search the whole library.');
    expect(html).toContain('0 matches');
  });

  it('/search?q=eutroph → 200，无命中时给出空态与相近推荐区', async () => {
    const { status, html } = await renderPage(SearchPage, '/search?q=eutroph');

    expect(status).toBe(200);
    expect(html).toContain('No match');
    expect(html).toContain('Nothing found for');
  });
});
