import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../src/content-engine/errors.ts';
import { loadRepository } from '../../src/content-engine/load.ts';
import { isReferenceEmpty, loadTaxonomy } from '../../src/content-engine/reference.ts';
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

function unit(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { slug: 'unit-a', title: 'Unit A', order: 0, overview: 'Overview A', ...overrides };
}

function moleculeType(key: string, subtypes: unknown): Record<string, unknown> {
  return { key, subtypes };
}

/** DEC-3 的完整空对象：八个字段都在且都是空数组；用 undefined 覆盖即模拟“缺该字段”。 */
function completeTaxonomy(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    units: [],
    moleculeTypes: [],
    functions: [],
    conceptCategories: [],
    tags: [],
    levels: [],
    resourceKinds: [],
    classes: [],
    ...overrides,
  };
}

function writeTaxonomy(taxonomy: unknown): string {
  return tempContentDir({ 'taxonomy.json': JSON.stringify(taxonomy) });
}

function taxonomyError(taxonomy: unknown): ValidationError {
  try {
    loadTaxonomy(writeTaxonomy(taxonomy));
  } catch (error) {
    expect(error).toBeInstanceOf(ValidationError);
    return error as ValidationError;
  }
  throw new Error('期望 taxonomy 校验失败，但没有抛错');
}

describe('taxonomy 文件状态（F-08）', () => {
  it('缺失 taxonomy.json → 空 ReferenceBundle，空站点仍能启动', () => {
    const directory = tempContentDir({});
    const reference = loadTaxonomy(directory);
    expect(isReferenceEmpty(reference)).toBe(true);
    expect(loadRepository(directory).entries).toHaveLength(0);
  });

  it('缺失 taxonomy.json 但有词条 → 按空表模式读入（不 fail）', () => {
    const directory = tempContentDir({ 'case/sample-eutrophication.md': caseFile() });
    const repository = loadRepository(directory);
    expect(repository.entries).toHaveLength(1);
    expect(isReferenceEmpty(repository.reference)).toBe(true);
  });

  it('字面 JSON null → fail closed，错误带文件路径并指明 null', () => {
    const directory = tempContentDir({
      'taxonomy.json': 'null',
      // 该 tags 值不在任何表内：若 null 被当成“缺失”，这会静默通过。
      'case/sample-eutrophication.md': caseFile({ tags: ['not-in-table'] }),
    });

    let caught: ValidationError | undefined;
    try {
      loadRepository(directory);
    } catch (error) {
      caught = error as ValidationError;
    }

    expect(caught).toBeInstanceOf(ValidationError);
    expect(caught?.field).toBe('file');
    expect(caught?.source).toBe(join(directory, 'taxonomy.json'));
    expect(caught?.message).toContain(join(directory, 'taxonomy.json'));
    expect(caught?.message).toMatch(/null/);
  });

  it.each([
    ['数组', []],
    ['字符串', 'taxonomy'],
    ['数字', 3],
    ['布尔', true],
  ])('顶层是%s → 报 taxonomy.json 必须是一个对象', (_name, value) => {
    const caught = taxonomyError(value);
    expect(caught.field).toBe('file');
    expect(caught.message).toMatch(/taxonomy\.json 必须是一个对象/);
  });

  it('合法完整空 taxonomy 对象 → 可读，且是空 ReferenceBundle', () => {
    const reference = loadTaxonomy(writeTaxonomy(completeTaxonomy()));
    expect(isReferenceEmpty(reference)).toBe(true);
    expect(loadRepository(writeTaxonomy(completeTaxonomy())).entries).toHaveLength(0);
  });

  it('坏结构的 taxonomy 让 loadRepository 整体抛 ValidationError（带文件与字段）', () => {
    const directory = tempContentDir({
      'taxonomy.json': JSON.stringify(
        completeTaxonomy({ units: [{ slug: 'Unit One', title: 'T', order: 0, overview: 'O' }] }),
      ),
    });

    let caught: ValidationError | undefined;
    try {
      loadRepository(directory);
    } catch (error) {
      caught = error as ValidationError;
    }

    expect(caught).toBeInstanceOf(ValidationError);
    expect(caught?.field).toBe('units');
    expect(caught?.message).toContain(join(directory, 'taxonomy.json'));
    expect(caught?.message).toContain('taxonomy.units[0].slug');
  });
});

describe('units 结构（F-18）', () => {
  const invalidUnits: Array<[string, unknown, RegExp]> = [
    ['unit 不是对象', 'unit-a', /taxonomy\.units\[0\] 必须是对象/],
    ['缺 slug', unit({ slug: undefined }), /taxonomy\.units\[0\]\.slug/],
    ['slug 非法（大写/空格）', unit({ slug: 'Unit A' }), /taxonomy\.units\[0\]\.slug/],
    ['slug 为空串', unit({ slug: '' }), /taxonomy\.units\[0\]\.slug/],
    ['缺 title', unit({ title: undefined }), /taxonomy\.units\[0\]\.title/],
    ['title 为空白', unit({ title: '   ' }), /taxonomy\.units\[0\]\.title/],
    ['缺 order', unit({ order: undefined }), /taxonomy\.units\[0\]\.order/],
    ['order 为负数', unit({ order: -1 }), /taxonomy\.units\[0\]\.order/],
    ['order 为小数', unit({ order: 1.5 }), /taxonomy\.units\[0\]\.order/],
    ['order 为字符串', unit({ order: '0' }), /taxonomy\.units\[0\]\.order/],
    ['缺 overview', unit({ overview: undefined }), /taxonomy\.units\[0\]\.overview/],
    ['overview 为空白', unit({ overview: '\t' }), /taxonomy\.units\[0\]\.overview/],
  ];

  it.each(invalidUnits)('%s → 被拒绝且指出字段/索引', (_name, item, pattern) => {
    const caught = taxonomyError(completeTaxonomy({ units: [item] }));
    expect(caught.field).toBe('units');
    expect(caught.message).toMatch(pattern);
  });

  it('units 缺失或不是数组 → 报 taxonomy.units', () => {
    const missing = taxonomyError(completeTaxonomy({ units: undefined }));
    expect(missing.field).toBe('units');
    expect(missing.message).toMatch(/taxonomy\.units 必须是数组/);

    const notArray = taxonomyError(completeTaxonomy({ units: {} }));
    expect(notArray.field).toBe('units');
    expect(notArray.message).toMatch(/taxonomy\.units 必须是数组/);
  });

  it('unit slug 重复 → 报出两个索引', () => {
    const caught = taxonomyError(
      completeTaxonomy({ units: [unit(), unit({ slug: 'unit-a', order: 1 })] }),
    );
    expect(caught.field).toBe('units');
    expect(caught.message).toContain('taxonomy.units[1].slug');
    expect(caught.message).toContain('taxonomy.units[0]');
  });

  it('两个 unit 可以有相同 order（order 只做结构校验，不要求唯一）', () => {
    const reference = loadTaxonomy(
      writeTaxonomy(
        completeTaxonomy({ units: [unit(), unit({ slug: 'unit-b', order: 0 })] }),
      ),
    );
    expect([...reference.units]).toEqual(['unit-a', 'unit-b']);
  });

  it('空 units 数组合法（不当坏配置）', () => {
    expect(() => loadTaxonomy(writeTaxonomy(completeTaxonomy({ units: [] })))).not.toThrow();
  });
});

describe('moleculeTypes 结构（F-18）', () => {
  const invalidTypes: Array<[string, unknown, RegExp]> = [
    ['type 不是对象', 'lipid', /taxonomy\.moleculeTypes\[0\] 必须是对象/],
    ['缺 key', { subtypes: [] }, /taxonomy\.moleculeTypes\[0\]\.key/],
    ['key 非法（大写）', { key: 'Lipid', subtypes: [] }, /taxonomy\.moleculeTypes\[0\]\.key/],
    ['缺 subtypes', { key: 'lipid' }, /taxonomy\.moleculeTypes\[0\]\.subtypes 必须是数组/],
    [
      'subtypes 不是数组',
      { key: 'lipid', subtypes: 'phospholipid' },
      /taxonomy\.moleculeTypes\[0\]\.subtypes 必须是数组/,
    ],
    [
      'subtypes 含空字符串',
      moleculeType('lipid', ['']),
      /taxonomy\.moleculeTypes\[0\]\.subtypes\[0\]/,
    ],
    [
      'subtypes 含非字符串',
      moleculeType('lipid', [3]),
      /taxonomy\.moleculeTypes\[0\]\.subtypes\[0\]/,
    ],
  ];

  it.each(invalidTypes)('%s → 被拒绝且指出字段/索引', (_name, item, pattern) => {
    const caught = taxonomyError(completeTaxonomy({ moleculeTypes: [item] }));
    expect(caught.field).toBe('moleculeTypes');
    expect(caught.message).toMatch(pattern);
  });

  it('moleculeTypes key 重复 → 拒绝（不再被 Map.set 静默覆盖）', () => {
    const caught = taxonomyError(
      completeTaxonomy({ moleculeTypes: [moleculeType('lipid', []), moleculeType('lipid', [])] }),
    );
    expect(caught.field).toBe('moleculeTypes');
    expect(caught.message).toContain('taxonomy.moleculeTypes[1].key');
    expect(caught.message).toContain('taxonomy.moleculeTypes[0]');
  });

  it('同一 type 内 subtype 重复 → 报出索引', () => {
    const caught = taxonomyError(
      completeTaxonomy({
        moleculeTypes: [moleculeType('lipid', ['phospholipid', 'phospholipid'])],
      }),
    );
    expect(caught.field).toBe('moleculeTypes');
    expect(caught.message).toContain('taxonomy.moleculeTypes[0].subtypes[1]');
    expect(caught.message).toContain('subtypes[0]');
  });

  it('不同 type 可以各有同名 subtype（只禁止同 type 内重复）', () => {
    const reference = loadTaxonomy(
      writeTaxonomy(
        completeTaxonomy({
          moleculeTypes: [
            moleculeType('lipid', ['phospholipid']),
            moleculeType('protein', ['phospholipid']),
          ],
        }),
      ),
    );
    expect(reference.moleculeTypeSubtypes.get('protein')).toEqual(['phospholipid']);
  });

  it('空 moleculeTypes 数组合法', () => {
    expect(() =>
      loadTaxonomy(writeTaxonomy(completeTaxonomy({ moleculeTypes: [] }))),
    ).not.toThrow();
  });
});

describe('字符串集合与固定常量（F-18）', () => {
  const sections = ['functions', 'conceptCategories', 'tags', 'levels', 'resourceKinds', 'classes'];

  it.each(sections)('%s 缺失 → 拒绝并报出字段', (name) => {
    const caught = taxonomyError(completeTaxonomy({ [name]: undefined }));
    expect(caught.field).toBe(name);
    expect(caught.message).toContain(`taxonomy.${name}`);
    expect(caught.message).toMatch(/必须是数组/);
  });

  it.each(sections)('%s 不是数组 → 拒绝并报出字段', (name) => {
    const caught = taxonomyError(completeTaxonomy({ [name]: 'x' }));
    expect(caught.field).toBe(name);
    expect(caught.message).toMatch(new RegExp(`taxonomy\\.${name} 必须是数组`));
  });

  const duplicates: Array<[string, unknown]> = [
    ['functions', ['energy', 'energy']],
    ['conceptCategories', ['ecology', 'ecology']],
    ['tags', ['ecology', 'ecology']],
    ['levels', ['SL', 'SL']],
    ['resourceKinds', ['book', 'book']],
  ];

  it.each(duplicates)('%s 重复值 → 报出索引', (name, values) => {
    const caught = taxonomyError(completeTaxonomy({ [name]: values }));
    expect(caught.field).toBe(name);
    expect(caught.message).toContain(`taxonomy.${name}[1]`);
    expect(caught.message).toContain(`taxonomy.${name}[0]`);
  });

  const invalidValues: Array<[string, unknown, RegExp]> = [
    ['functions', [''], /taxonomy\.functions\[0\]/],
    ['conceptCategories', [7], /taxonomy\.conceptCategories\[0\]/],
    ['tags', ['   '], /taxonomy\.tags\[0\]/],
    ['levels', ['HIGH'], /taxonomy\.levels\[0\]/],
    ['resourceKinds', ['video'], /taxonomy\.resourceKinds\[0\]/],
  ];

  it.each(invalidValues)('%s 元素非法 → 拒绝并报出索引', (name, values, pattern) => {
    const caught = taxonomyError(completeTaxonomy({ [name]: values }));
    expect(caught.field).toBe(name);
    expect(caught.message).toMatch(pattern);
  });

  it('levels / resourceKinds 按现有固定常量校验内容', () => {
    const reference = loadTaxonomy(
      writeTaxonomy(
        completeTaxonomy({
          levels: ['SL', 'HL', 'BOTH'],
          resourceKinds: ['book', 'practice', 'article'],
        }),
      ),
    );
    expect(isReferenceEmpty(reference)).toBe(true);
  });

  it('classes 只要求存在且是数组，v1 空数组合法', () => {
    expect(() => loadTaxonomy(writeTaxonomy(completeTaxonomy({ classes: [] })))).not.toThrow();
    expect(() =>
      loadTaxonomy(writeTaxonomy(completeTaxonomy({ classes: [{ any: 'thing' }] }))),
    ).not.toThrow();
  });

  it('各集合为空数组是合法配置', () => {
    expect(() => loadTaxonomy(writeTaxonomy(completeTaxonomy()))).not.toThrow();
  });
});

describe('kebab-case 命名（DEC-3 第二批 review）', () => {
  const invalidSubtypes: Array<[string, string]> = [
    ['大写', 'Phospholipid'],
    ['空格', 'phospho lipid'],
    ['斜杠', 'phospho/lipid'],
    ['下划线', 'phospho_lipid'],
  ];

  it.each(invalidSubtypes)('molecule subtype 含%s → 拒绝并报出索引', (_name, subtype) => {
    const caught = taxonomyError(
      completeTaxonomy({ moleculeTypes: [moleculeType('lipid', [subtype])] }),
    );
    expect(caught.field).toBe('moleculeTypes');
    expect(caught.message).toContain('taxonomy.moleculeTypes[0].subtypes[0]');
    expect(caught.message).toMatch(/合法 slug/);
  });

  const invalidSlugValues: Array<[string, string, string]> = [
    ['functions', '大写', 'Energy'],
    ['functions', '空格', 'cell signaling'],
    ['functions', '斜杠', 'cell/signaling'],
    ['conceptCategories', '大写', 'Ecology'],
    ['conceptCategories', '空格', 'cell biology'],
    ['conceptCategories', '斜杠', 'cell/biology'],
    ['tags', '大写', 'Eutrophication'],
    ['tags', '空格', 'eu trophic'],
    ['tags', '斜杠', 'eu/trophic'],
  ];

  it.each(invalidSlugValues)('%s 的元素含%s → 拒绝并报出索引', (name, _kind, value) => {
    const caught = taxonomyError(completeTaxonomy({ [name]: [value] }));
    expect(caught.field).toBe(name);
    expect(caught.message).toContain(`taxonomy.${name}[0]`);
    expect(caught.message).toMatch(/合法 slug/);
  });

  it('kebab-case（小写字母/数字/单连字符）值通过，且完整空 taxonomy 依旧合法', () => {
    const reference = loadTaxonomy(
      writeTaxonomy(
        completeTaxonomy({
          moleculeTypes: [moleculeType('lipid', ['poly-unsaturated-2'])],
          functions: ['energy-2'],
          conceptCategories: ['cell-biology'],
          tags: ['abc-123'],
        }),
      ),
    );
    expect(reference.moleculeTypeSubtypes.get('lipid')).toEqual(['poly-unsaturated-2']);
    expect(reference.functions.has('energy-2')).toBe(true);
    expect(reference.conceptCategories.has('cell-biology')).toBe(true);
    expect(reference.tags.has('abc-123')).toBe(true);
    expect(() => loadTaxonomy(writeTaxonomy(completeTaxonomy()))).not.toThrow();
  });

  it('levels / resourceKinds 不被 kebab-case 规则误收紧，仍按固定常量通过', () => {
    const reference = loadTaxonomy(
      writeTaxonomy(
        completeTaxonomy({
          levels: ['SL', 'HL', 'BOTH'],
          resourceKinds: ['book', 'practice', 'article'],
        }),
      ),
    );
    expect(isReferenceEmpty(reference)).toBe(true);
  });
});
describe('真实 content/taxonomy.json', () => {
  it('可读且暴露的值与仓库一致', () => {
    const reference = loadTaxonomy('content');
    expect([...reference.units]).toEqual(['unit-placeholder']);
    expect(reference.moleculeTypeSubtypes.get('lipid')).toEqual(['phospholipid', 'steroid']);
    expect(reference.moleculeTypeSubtypes.get('carb')).toEqual([]);
    expect(reference.functions.has('energy')).toBe(true);
    expect(reference.conceptCategories.has('ecology')).toBe(true);
    expect(reference.tags.has('eutrophication')).toBe(true);
  });
});
