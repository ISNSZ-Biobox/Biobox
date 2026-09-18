import { describe, expect, it } from 'vitest';
import { loadRepository } from '../../src/content-engine/load.ts';
import { ValidationError } from '../../src/content-engine/errors.ts';
import { entryFile, tempContentDir } from '../helpers.ts';

const CASE_FRONTMATTER = {
  title: 'Eutrophication',
  slug: 'sample-eutrophication',
  kind: 'case',
  author: 'tester',
  updatedAt: '2026-09-18',
  sample: true,
  units: ['unit-placeholder'],
  level: 'BOTH',
  tags: ['ecology'],
  sources: [{ label: 'Oxford IB Biology 2023, p.311' }],
  exampleQ: { question: 'Q', answer: 'A' },
};

const CASE_BODY =
  '## Definition\nA.\n\n## Diagram\nB.\n\n## Background\nC.\n\n## Mechanism\nD.\n\n## Evidence\nE.\n';

function caseFile(overrides: Record<string, unknown> = {}): string {
  return entryFile({ ...CASE_FRONTMATTER, ...overrides }, CASE_BODY);
}

describe('真实仓库内容（content/）', () => {
  it('五个样例全部读入且都标为样例', () => {
    const repository = loadRepository('content');
    expect(repository.entries).toHaveLength(5);
    expect(repository.samples).toHaveLength(5);
    expect(repository.entries.every((entry) => entry.sample)).toBe(true);
  });

  it('每类恰好一份样例', () => {
    const repository = loadRepository('content');
    for (const kind of ['molecule', 'concept', 'case', 'resource', 'help'] as const) {
      expect(repository.entries.filter((entry) => entry.kind === kind)).toHaveLength(1);
    }
  });

  it('样例图片文件存在且能被解析出 definition', () => {
    const repository = loadRepository('content');
    const entry = repository.bySlug.get('sample-eutrophication');
    expect(entry?.image).toBe('sample-eutrophication.png');
    expect(entry?.definition).toContain('Eutrophication is');
  });

  it('不受 taxonomy 空表影响（stub 模式不查值域）', () => {
    const repository = loadRepository('content');
    expect(repository.reference.units.size).toBe(0);
    expect(repository.entries.length).toBeGreaterThan(0);
  });
});

describe('跨文件规则', () => {
  it('slug 跨类型重复 → 报 slug', () => {
    const directory = tempContentDir({
      'case/sample-a.md': caseFile({ slug: 'sample-a' }),
      'concept/sample-a.md': entryFile(
        {
          title: 'B',
          slug: 'sample-a',
          kind: 'concept',
          author: 'tester',
          updatedAt: '2026-09-18',
          sample: true,
          units: ['unit-placeholder'],
          level: 'SL',
          tags: ['ecology'],
          sources: [{ label: 'X' }],
          exampleQ: { question: 'Q', answer: 'A' },
          category: 'ecology',
        },
        '## Definition\nA.\n\n## Diagram\nB.\n',
      ),
    });
    expect(() => loadRepository(directory)).toThrowError(ValidationError);
  });

  it('help order 重复 → 报 order', () => {
    const help = (slug: string): string =>
      entryFile(
        {
          title: 'Q',
          slug,
          kind: 'help',
          author: 'tester',
          updatedAt: '2026-09-18',
          sample: true,
          order: 1,
        },
        '## Answer\nA.\n',
      );
    const directory = tempContentDir({
      'help/sample-a.md': help('sample-a'),
      'help/sample-b.md': help('sample-b'),
    });
    expect(() => loadRepository(directory)).toThrowError(ValidationError);
  });

  it('样例超过 10 份 → 报 sample', () => {
    const files: Record<string, string> = {};
    for (let index = 0; index < 11; index += 1) {
      const slug = `sample-case-${index}`;
      files[`case/${slug}.md`] = caseFile({ slug });
    }
    const directory = tempContentDir(files);
    expect(() => loadRepository(directory)).toThrowError(ValidationError);
  });

  it('目录不存在时返回空仓库', () => {
    const directory = tempContentDir({});
    const repository = loadRepository(directory);
    expect(repository.entries).toHaveLength(0);
  });
});
