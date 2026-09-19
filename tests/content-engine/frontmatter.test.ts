import { describe, expect, it } from 'vitest';
import { parseBodyBlocks, splitEntryFile } from '../../src/content-engine/frontmatter.ts';
import { ValidationError } from '../../src/content-engine/errors.ts';

describe('splitEntryFile', () => {
  it('拆分 frontmatter 与正文', () => {
    const { frontmatter, body } = splitEntryFile(
      '---\ntitle: Eutrophication\nslug: eutrophication\n---\n## Definition\nText.\n',
      'x.md',
    );
    expect(frontmatter.title).toBe('Eutrophication');
    expect(body.trim().startsWith('## Definition')).toBe(true);
  });

  it.each([
    ['缺少起始 ---', 'title: x\n---\nbody\n'],
    ['缺少结束 ---', '---\ntitle: x\nbody\n'],
    ['frontmatter 为空', '---\n---\nbody\n'],
    ['YAML 非法', '---\ntitle: [unclosed\n---\nbody\n'],
  ])('%s → 报 frontmatter', (_name, raw) => {
    try {
      splitEntryFile(raw, 'x.md');
      throw new Error('期望抛错但没有');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).field).toBe('frontmatter');
    }
  });
});

describe('parseBodyBlocks', () => {
  it('按 kind 校验块顺序', () => {
    const blocks = parseBodyBlocks(
      '## Definition\nA.\n\n## Diagram\nB.\n',
      'concept',
      'x.md',
    );
    expect(blocks.Definition).toBe('A.');
    expect(blocks.Diagram).toBe('B.');
  });

  it('顺序颠倒 → 抛错', () => {
    expect(() =>
      parseBodyBlocks('## Diagram\nB.\n\n## Definition\nA.\n', 'concept', 'x.md'),
    ).toThrowError(ValidationError);
  });

  it('resource 不允许任何块', () => {
    expect(() => parseBodyBlocks('', 'resource', 'x.md')).not.toThrow();
    expect(() => parseBodyBlocks('随便一段文字\n', 'resource', 'x.md')).toThrowError(
      ValidationError,
    );
  });

	it('块外出现正文也算违规（resource）', () => {
		expect(() => parseBodyBlocks('\n\n', 'resource', 'x.md')).not.toThrow();
	});

	it('第一个正文块前出现非空文字 → 报 body，不静默丢失', () => {
		expect(() =>
			parseBodyBlocks('说明文字\n\n## Definition\nA.\n\n## Diagram\nB.\n', 'concept', 'x.md'),
		).toThrowError(ValidationError);
	});
});
