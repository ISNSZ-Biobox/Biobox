import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closestEntries, rebuildIndex, searchEntries, suggest } from '../../src/server/search.ts';
import type { Entry, Kind } from '../../src/content-engine/types.ts';
import {
  FIXTURE_SLUGS,
  fixtureFiles,
  makeEmptyKindDirs,
  makeFixtureWorld,
} from '../fixtures/content.ts';

function entry(slug: string, title: string, overrides: Partial<Entry> = {}): Entry {
  return {
    path: `content/case/${slug}.md`,
    kind: 'case' as Kind,
    slug,
    title,
    author: 'tester',
    updatedAt: '2026-01-01',
    sample: true,
    units: ['unit-placeholder'],
    level: 'BOTH',
    tags: [],
    sources: [],
    exampleQ: null,
    image: null,
    imageAlt: null,
    caption: null,
    type: null,
    subtype: null,
    functions: [],
    category: null,
    resourceKind: null,
    url: null,
    why: null,
    order: null,
    blocks: {},
    definition: '',
    ...overrides,
  };
}

const withEntries = (entries: Entry[]): void => {
  rebuildIndex(() => entries);
};

// F-06：默认装配（rebuildIndex() → allEntries() → loadRepository('content')）改在
// fixture 世界里验证，不再读真实 content/ 的 sample-eutrophication。
const world = makeFixtureWorld(fixtureFiles({ case: { title: 'Eutrophication' } }));
const originalCwd = process.cwd();

beforeAll(() => {
  process.chdir(world.root);
});

afterAll(() => {
  process.chdir(originalCwd);
});

describe('默认索引装配（fixture content/）', () => {
  it('rebuildIndex() 的默认 loader 能读到 content/ 里的 fixture 条目', () => {
    rebuildIndex();
    const slugs = searchEntries('eutroph').map((item) => item.slug);
    expect(slugs).toContain(FIXTURE_SLUGS.case);
  });

  it('大小写不敏感', () => {
    rebuildIndex();
    expect(searchEntries('EUTROPH').map((item) => item.slug)).toEqual(
      searchEntries('eutroph').map((item) => item.slug),
    );
  });

  it('空内容仓库（五个 kind 目录为空）→ 默认装配不抛错且搜索为空', () => {
    const empty = makeEmptyKindDirs();
    process.chdir(empty);
    try {
      rebuildIndex();
      expect(searchEntries('eutroph')).toEqual([]);
      expect(suggest('eutroph')).toEqual([]);
      expect(closestEntries('eutroph')).toEqual([]);
    } finally {
      process.chdir(world.root);
    }
  });
});

describe('searchEntries 匹配与排序', () => {
  it('三级排序：完全匹配 > 前缀 > 子串', () => {
    withEntries([
      entry('sample-substring', 'The trophic levels'),
      entry('sample-prefix', 'Trophic cascade'),
      entry('sample-exact', 'Trophic'),
    ]);
    expect(searchEntries('trophic').map((item) => item.slug)).toEqual([
      'sample-exact',
      'sample-prefix',
      'sample-substring',
    ]);
  });

  it('同级内 updatedAt 降序，updatedAt 相同时 slug 升序', () => {
    withEntries([
      entry('sample-b', 'Alpha beta', { updatedAt: '2026-05-01' }),
      entry('sample-a', 'Alpha alpha', { updatedAt: '2026-05-01' }),
      entry('sample-c', 'Alpha gamma', { updatedAt: '2026-09-09' }),
    ]);
    expect(searchEntries('alpha').map((item) => item.slug)).toEqual([
      'sample-c',
      'sample-a',
      'sample-b',
    ]);
  });

  it('只匹配标题，不匹配定义正文', () => {
    withEntries([entry('sample-body', 'Something else', { definition: 'eutrophication explained' })]);
    expect(searchEntries('eutroph')).toEqual([]);
  });

  it('空 query 返回空数组而不是全量', () => {
    withEntries([entry('sample-a', 'Alpha')]);
    expect(searchEntries('')).toEqual([]);
    expect(searchEntries('   ')).toEqual([]);
  });
});

describe('suggest 联想', () => {
  it('至多 6 条', () => {
    withEntries(
      Array.from({ length: 9 }, (_, index) =>
        entry(`sample-term-${index}`, `Trophic ${index}`, { updatedAt: `2026-01-0${index % 9}` }),
      ),
    );
    expect(suggest('trophic')).toHaveLength(6);
  });

  it('只返回标题与链接，不泄漏 Entry 内部字段', () => {
    withEntries([entry('sample-eutrophication', 'Eutrophication', { kind: 'case' })]);
    expect(suggest('eutroph')).toEqual([
      { title: 'Eutrophication', href: '/case-studies/sample-eutrophication' },
    ]);
  });

  it('空 query 返回空数组', () => {
    withEntries([entry('sample-a', 'Alpha')]);
    expect(suggest('')).toEqual([]);
  });
});

describe('closestEntries 空态相近推荐', () => {
  it('按编辑距离排序，最近的在最前', () => {
    withEntries([
      entry('sample-far', 'Phospholipid'),
      entry('sample-near', 'Eutrophication'),
      entry('sample-mid', 'Trophic levels'),
    ]);
    expect(closestEntries('eutrof')[0]?.slug).toBe('sample-near');
  });

  it('默认只给 3 条', () => {
    withEntries(Array.from({ length: 6 }, (_, index) => entry(`sample-${index}`, `Term ${index}`)));
    expect(closestEntries('term')).toHaveLength(3);
  });

  it('空 query 返回空数组', () => {
    withEntries([entry('sample-a', 'Alpha')]);
    expect(closestEntries('')).toEqual([]);
  });
});

describe('rebuildIndex 与降级', () => {
  it('重建后新内容立即可查', () => {
    withEntries([entry('sample-old', 'Old term')]);
    expect(searchEntries('new')).toEqual([]);

    rebuildIndex(() => [entry('sample-new', 'New term')]);
    expect(searchEntries('new').map((item) => item.slug)).toEqual(['sample-new']);
    expect(searchEntries('old')).toEqual([]);
  });

  it('运行中重建失败 → 保留上一版索引，且不抛错', () => {
    withEntries([entry('sample-kept', 'Kept term')]);
    expect(() =>
      rebuildIndex(() => {
        throw new Error('索引构建失败');
      }),
    ).not.toThrow();
    expect(searchEntries('kept').map((item) => item.slug)).toEqual(['sample-kept']);
  });

  it('冷启动构建失败 → 空态且不抛错', async () => {
    vi.resetModules();
    const fresh = await import('../../src/server/search.ts');
    expect(() =>
      fresh.rebuildIndex(() => {
        throw new Error('索引构建失败');
      }),
    ).not.toThrow();
    expect(fresh.searchEntries('eutroph')).toEqual([]);
  });
});
