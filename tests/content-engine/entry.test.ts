import { describe, expect, it } from 'vitest';
import { validateEntry } from '../../src/content-engine/entry.ts';
import { ValidationError } from '../../src/content-engine/errors.ts';
import { emptyReference, rawEntry, reference, without } from '../helpers.ts';

function expectField(run: () => unknown, field: string): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).field).toBe(field);
    return;
  }
  throw new Error(`期望在字段 ${field} 上报错，但没有任何错误抛出`);
}

describe('合法样例', () => {
  it('五种类型都能通过', () => {
    for (const kind of ['molecule', 'concept', 'case', 'resource', 'help'] as const) {
      expect(() => validateEntry(rawEntry({ kind }), reference())).not.toThrow();
    }
  });

  it('definition 取 Definition 首句', () => {
    const entry = validateEntry(
      rawEntry({
        kind: 'molecule',
        body: '## Definition\nFirst sentence here. Second sentence.\n\n## Diagram\nX.\n',
      }),
      reference(),
    );
    expect(entry.definition).toBe('First sentence here.');
  });

  it('resource 的 definition 取 why，help 的取 Answer 首句', () => {
    const resource = validateEntry(rawEntry({ kind: 'resource' }), reference());
    expect(resource.definition).toBe('Matches the current syllabus.');

    const help = validateEntry(
      rawEntry({ kind: 'help', body: '## Answer\nYes it is. More text.\n' }),
      reference(),
    );
    expect(help.definition).toBe('Yes it is.');
  });

  it('空分类表时跳过值域校验（ITEM-1 stub 模式）', () => {
    const entry = rawEntry({ kind: 'molecule' });
    expect(() => validateEntry(entry, emptyReference)).not.toThrow();
  });
});

describe('通用字段', () => {
  interface CommonCase {
    name: string;
    field: string;
    override: Record<string, unknown>;
    fileName?: string;
  }

  const commonCases: CommonCase[] = [
    { name: '缺少 title', override: { title: undefined }, field: 'title' },
    { name: 'title 为空', override: { title: '   ' }, field: 'title' },
    { name: 'title 超长', override: { title: 'x'.repeat(121) }, field: 'title' },
    { name: '缺少 author', override: { author: undefined }, field: 'author' },
    { name: 'updatedAt 格式错', override: { updatedAt: '2026/09/18' }, field: 'updatedAt' },
    {
      name: 'slug 含大写',
      override: { slug: 'Sample-Term' },
      field: 'slug',
      fileName: 'Sample-Term.md',
    },
    {
      name: 'slug 含下划线',
      override: { slug: 'sample_term' },
      field: 'slug',
      fileName: 'sample_term.md',
    },
    {
      name: 'slug 超长',
      override: { slug: `a${'-b'.repeat(40)}` },
      field: 'slug',
      fileName: `a${'-b'.repeat(40)}.md`,
    },
  ];

  it.each(commonCases)('$name → 报 $field', ({ override, field, fileName }) => {
    const entry = rawEntry({ kind: 'case' });
    entry.frontmatter = { ...entry.frontmatter, ...override };
    if (fileName !== undefined) entry.fileName = fileName;
    expectField(() => validateEntry(entry, reference()), field);
  });

  it('文件名与 slug 不一致 → 报 slug', () => {
    expectField(
      () => validateEntry(rawEntry({ kind: 'case', fileName: 'other.md' }), reference()),
      'slug',
    );
  });

  it('kind 与所在目录不一致 → 报 kind', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({ kind: 'case', frontmatter: { kind: 'molecule' } }),
          reference(),
        ),
      'kind',
    );
  });

  it('出现未允许字段 → 报该字段名', () => {
    expectField(
      () => validateEntry(rawEntry({ kind: 'case', frontmatter: { foo: 'bar' } }), reference()),
      'foo',
    );
  });

  it.each([
    ['词条类互串：concept 带 type', 'concept', { type: 'lipid' }],
    ['词条类互串：case 带 category', 'case', { category: 'ecology' }],
    ['resource 带 units', 'resource', { units: ['unit-placeholder'] }],
    ['help 带 tags', 'help', { tags: ['ecology'] }],
    ['molecule 带 order', 'molecule', { order: 1 }],
  ])('%s → 报该字段', (_name, kind, override) => {
    const entry = rawEntry({ kind: kind as 'concept' });
    entry.frontmatter = { ...entry.frontmatter, ...override };
    const field = Object.keys(override)[0] ?? '';
    expectField(() => validateEntry(entry, reference()), field);
  });
});

describe('样例标记（DEC-11）', () => {
  it('sample- 前缀但缺 sample: true → 报 sample', () => {
    const entry = rawEntry({ kind: 'case', slug: 'sample-eutrophication' });
    entry.frontmatter = without(entry.frontmatter, 'sample');
    expectField(() => validateEntry(entry, reference()), 'sample');
  });

  it('非样例文件带 sample: true → 报 sample', () => {
    expectField(
      () => validateEntry(rawEntry({ kind: 'case', slug: 'eutrophication' }), reference()),
      'sample',
    );
  });

  it('sample: false → 报 sample', () => {
    const entry = rawEntry({ kind: 'case', frontmatter: { sample: false } });
    expectField(() => validateEntry(entry, reference()), 'sample');
  });
});

describe('正文块（DEC-2）', () => {
  it('顺序错 → 报 body', () => {
    const entry = rawEntry({
      kind: 'molecule',
      body: '## Diagram\nX.\n\n## Definition\nY.\n',
    });
    expectField(() => validateEntry(entry, reference()), 'body');
  });

  it('缺块 → 报 body', () => {
    expectField(
      () => validateEntry(rawEntry({ kind: 'molecule', body: '## Definition\nY.\n' }), reference()),
      'body',
    );
  });

  it('块内容为空 → 报 body', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({ kind: 'molecule', body: '## Definition\n\n## Diagram\nX.\n' }),
          reference(),
        ),
      'body',
    );
  });

  it('resource 有正文 → 报 body', () => {
    expectField(
      () => validateEntry(rawEntry({ kind: 'resource', body: '## Whatever\nX.\n' }), reference()),
      'body',
    );
  });

  it('正文里出现 ## Example 块 → 报 body（例题只放 frontmatter）', () => {
    const entry = rawEntry({
      kind: 'case',
      body:
        '## Definition\nA.\n\n## Diagram\nB.\n\n## Background\nC.\n\n## Mechanism\nD.\n\n## Evidence\nE.\n\n## Example\nF.\n',
    });
    expectField(() => validateEntry(entry, reference()), 'body');
  });
});

describe('来源 sources', () => {
  it.each([
    ['空数组', [], 'sources'],
    ['label 为空', [{ label: '   ' }], 'sources'],
    ['url 不是 http', [{ label: 'L', url: 'ftp://x' }], 'sources'],
    ['含未允许字段', [{ label: 'L', page: 12 }], 'sources'],
  ])('%s → 报 sources', (_name, value, field) => {
    expectField(
      () =>
        validateEntry(rawEntry({ kind: 'case', frontmatter: { sources: value } }), reference()),
      field,
    );
  });

  it('url 显式 null → 报 sources（null 不是「未提供」，不能静默当缺失）', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({
            kind: 'case',
            frontmatter: { sources: [{ label: 'Oxford IB Biology 2023, p.311', url: null }] },
          }),
          reference(),
        ),
      'sources',
    );
  });

  it('url 为合法链接仍通过（正向守卫）', () => {
    expect(() =>
      validateEntry(
        rawEntry({
          kind: 'case',
          frontmatter: {
            sources: [{ label: 'Oxford IB Biology 2023, p.311', url: 'https://example.com/x' }],
          },
        }),
        reference(),
      ),
    ).not.toThrow();
  });
});

describe('例题 exampleQ', () => {
  it('缺 answer → 报 exampleQ', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({ kind: 'case', frontmatter: { exampleQ: { question: 'Q' } } }),
          reference(),
        ),
      'exampleQ',
    );
  });

  it('answer 为空 → 报 exampleQ', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({ kind: 'case', frontmatter: { exampleQ: { question: 'Q', answer: '  ' } } }),
          reference(),
        ),
      'exampleQ',
    );
  });
});

describe('图片与替代文字（DEC-2）', () => {
  it('有 image 无 imageAlt → 报 imageAlt', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({ kind: 'case', frontmatter: { image: 'sample-term.png' } }),
          reference(),
        ),
      'imageAlt',
    );
  });

  it('无 image 却有 imageAlt → 报 imageAlt', () => {
    expectField(
      () =>
        validateEntry(rawEntry({ kind: 'case', frontmatter: { imageAlt: 'alt' } }), reference()),
      'imageAlt',
    );
  });

  it('裸文件名 {slug}.{ext} 通过（正向守卫）', () => {
    expect(() =>
      validateEntry(
        rawEntry({
          kind: 'case',
          frontmatter: { image: 'sample-term.png', imageAlt: 'alt text' },
        }),
        reference(),
      ),
    ).not.toThrow();
  });

  it.each([
    ['svg 被拒', 'sample-term.svg'],
    ['大写扩展名被拒', 'sample-term.PNG'],
    ['双后缀被拒', 'sample-term.png.jpg'],
    ['文件名与 slug 不符', 'other-name.png'],
    ['相对路径前缀被拒', '../../sample-term.png'],
    ['带目录的相对路径前缀被拒', '../other/sample-term.png'],
    ['绝对路径前缀被拒', '/sample-term.png'],
    ['多级路径前缀被拒', 'foo/bar/sample-term.png'],
    ['路径穿越后缀被拒', 'sample-term.png/../sample-term.png'],
  ])('%s → 报 image', (_name, image) => {
    expectField(
      () =>
        validateEntry(
          rawEntry({
            kind: 'case',
            frontmatter: { image, imageAlt: 'alt text' },
          }),
          reference(),
        ),
      'image',
    );
  });

  // B1：YAML 显式 null（`image:` / `image: null`）不是「字段未提供」，必须 fail loud。
  it.each([
    ['image 显式 null', { image: null }, 'image'],
    ['imageAlt 显式 null（有 image）', { image: 'sample-term.png', imageAlt: null }, 'imageAlt'],
    ['imageAlt 显式 null（无 image）', { imageAlt: null }, 'imageAlt'],
    ['caption 显式 null', { caption: null }, 'caption'],
  ])('%s → 报 %s', (_name, override, field) => {
    expectField(
      () => validateEntry(rawEntry({ kind: 'case', frontmatter: override }), reference()),
      field,
    );
  });

  it('image + imageAlt 都是合法字符串仍通过（正向守卫）', () => {
    expect(() =>
      validateEntry(
        rawEntry({
          kind: 'case',
          frontmatter: { image: 'sample-term.png', imageAlt: 'alt text', caption: 'Caption' },
        }),
        reference(),
      ),
    ).not.toThrow();
  });
});

describe('分类表值域（DEC-3）', () => {
  it('units 值不在表内 → 报 units', () => {
    expectField(
      () =>
        validateEntry(rawEntry({ kind: 'case', frontmatter: { units: ['nope'] } }), reference()),
      'units',
    );
  });

  it('tags 值不在表内 → 报 tags', () => {
    expectField(
      () =>
        validateEntry(rawEntry({ kind: 'case', frontmatter: { tags: ['nope'] } }), reference()),
      'tags',
    );
  });

  it('level 非法 → 报 level', () => {
    expectField(
      () =>
        validateEntry(rawEntry({ kind: 'case', frontmatter: { level: 'HIGH' } }), reference()),
      'level',
    );
  });

  it('molecule type 不在表内 → 报 type', () => {
    expectField(
      () =>
        validateEntry(rawEntry({ kind: 'molecule', frontmatter: { type: 'nope' } }), reference()),
      'type',
    );
  });

  it('functions 值不在表内 → 报 functions', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({ kind: 'molecule', frontmatter: { functions: ['nope'] } }),
          reference(),
        ),
      'functions',
    );
  });

  it('concept category 不在表内 → 报 category', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({ kind: 'concept', frontmatter: { category: 'nope' } }),
          reference(),
        ),
      'category',
    );
  });
});

describe('molecule subtype 条件必填（NB1 修复）', () => {
  it('该 type 有细分值时 subtype 必填', () => {
    const entry = rawEntry({ kind: 'molecule' });
    entry.frontmatter = without(entry.frontmatter, 'subtype');
    expectField(() => validateEntry(entry, reference()), 'subtype');
  });

  it('该 type 没有细分值时 subtype 必须不出现', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({
            kind: 'molecule',
            frontmatter: { type: 'carb', subtype: 'phospholipid' },
          }),
          reference(),
        ),
      'subtype',
    );
  });

  it('subtype 不属于该 type → 报 subtype', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({ kind: 'molecule', frontmatter: { subtype: 'steroidx' } }),
          reference(),
        ),
      'subtype',
    );
  });

  it('carb 不带 subtype 可以通过', () => {
    const entry = rawEntry({ kind: 'molecule', frontmatter: { type: 'carb' } });
    entry.frontmatter = without(entry.frontmatter, 'subtype');
    expect(() => validateEntry(entry, reference())).not.toThrow();
  });

  // B1：carb 没有细分值，旧实现把 subtype: null 当成「未提供」而放行；null 是坏值，必须报 subtype。
  it('subtype 显式 null → 报 subtype（不能当作未提供绕过「必须不出现」）', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({ kind: 'molecule', frontmatter: { type: 'carb', subtype: null } }),
          reference(),
        ),
      'subtype',
    );
  });
});

describe('resource 与 help 专有字段', () => {
  it('resourceKind 非法 → 报 resourceKind', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({ kind: 'resource', frontmatter: { resourceKind: 'video' } }),
          reference(),
        ),
      'resourceKind',
    );
  });

  it('url 非 http → 报 url', () => {
    expectField(
      () =>
        validateEntry(
          rawEntry({ kind: 'resource', frontmatter: { url: 'example.com' } }),
          reference(),
        ),
      'url',
    );
  });

  it.each([
    ['负数', -1],
    ['小数', 1.5],
    ['字符串', '0'],
  ])('help order 为 %s → 报 order', (_name, value) => {
    expectField(
      () => validateEntry(rawEntry({ kind: 'help', frontmatter: { order: value } }), reference()),
      'order',
    );
  });
});
