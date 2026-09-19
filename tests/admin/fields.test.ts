import { describe, expect, it } from 'vitest';
import { FIELD_SCHEMA, buildOptions } from '../../src/admin/fields.ts';
import { parseSaveForm } from '../../src/admin/parseForm.ts';
import { ALLOWED_FIELDS, KINDS, LEVELS, RESOURCE_KINDS, type Kind } from '../../src/content-engine/types.ts';
import { emptyReference, reference } from '../helpers.ts';

const SERVER_WRITTEN = ['author', 'updatedAt', 'sample'];

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

describe('字段规格与校验白名单同集合（防漂移）', () => {
  it.each(KINDS)('%s：表单纯字段 + 服务端字段 = 校验白名单', (kind) => {
    const spec = FIELD_SCHEMA[kind].map((field) => field.name);
    expect([...spec, ...SERVER_WRITTEN].sort()).toEqual([...ALLOWED_FIELDS[kind]].sort());
  });

  it.each(KINDS)('%s：字段名不重复', (kind) => {
    const names = FIELD_SCHEMA[kind].map((field) => field.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(KINDS)('%s：每个字段都有控件与显示名', (kind) => {
    for (const field of FIELD_SCHEMA[kind]) {
      expect(field.control, field.name).toBeTruthy();
      expect(field.label, field.name).not.toBe('');
    }
  });

  it('只有 molecule 有 subtype，且它的选项来自所选 type 的 subtypes', () => {
    const withSubtype = KINDS.filter((kind) =>
      FIELD_SCHEMA[kind].some((field) => field.name === 'subtype'),
    );
    expect(withSubtype).toEqual(['molecule']);
    expect(FIELD_SCHEMA.molecule.find((field) => field.name === 'subtype')?.optionsFrom).toBe(
      'subtypes',
    );
  });

  it('resource 与 help 不含词条类字段', () => {
    for (const kind of ['resource', 'help'] as Kind[]) {
      const names = FIELD_SCHEMA[kind].map((field) => field.name);
      for (const forbidden of ['units', 'level', 'tags', 'sources', 'exampleQ', 'image']) {
        expect(names, `${kind} 不应有 ${forbidden}`).not.toContain(forbidden);
      }
    }
  });
});

describe('parseSaveForm：基本形状', () => {
  it('从隐藏字段读 kind 与 intent，并写回 fields.kind', () => {
    const parsed = parseSaveForm(form([['kind', 'case'], ['intent', 'create']]));

    expect('error' in parsed).toBe(false);
    if ('error' in parsed) return;
    expect(parsed.kind).toBe('case');
    expect(parsed.intent).toBe('create');
    expect((parsed.fields as Record<string, unknown>).kind).toBe('case');
  });

  it('kind 非法 → 返回错误而不是抛异常', () => {
    expect(parseSaveForm(form([['kind', 'unknown'], ['intent', 'create']]))).toEqual({ error: 'kind' });
  });

  it('intent 非法 → 返回错误', () => {
    expect(parseSaveForm(form([['kind', 'case'], ['intent', 'upsert']]))).toEqual({ error: 'intent' });
  });

  it('未填的可选字段不写进 fields（交给 validateEntry 判断缺什么）', () => {
    const parsed = parseSaveForm(form([['kind', 'case'], ['intent', 'create'], ['title', 'Hello']]));

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.fields).toEqual({ kind: 'case', title: 'Hello' });
  });

  it('空白字符串视为未填', () => {
    const parsed = parseSaveForm(form([['kind', 'case'], ['intent', 'create'], ['title', '   ']]));

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.fields).toEqual({ kind: 'case' });
  });
});

describe('parseSaveForm：控件到值的映射', () => {
  it('复选框组取多值（units / tags / functions）', () => {
    const parsed = parseSaveForm(
      form([
        ['kind', 'molecule'],
        ['intent', 'create'],
        ['units', 'unit-placeholder'],
        ['tags', 'ecology'],
        ['tags', 'eutrophication'],
        ['functions', 'energy'],
        ['functions', 'immune'],
      ]),
    );

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.fields.units).toEqual(['unit-placeholder']);
    expect(parsed.fields.tags).toEqual(['ecology', 'eutrophication']);
    expect(parsed.fields.functions).toEqual(['energy', 'immune']);
  });

  it('一个都不勾选时不写该字段', () => {
    const parsed = parseSaveForm(form([['kind', 'case'], ['intent', 'create']]));

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.fields.units).toBeUndefined();
    expect(parsed.fields.tags).toBeUndefined();
  });

  it('sources 按行解析，按第一个 | 切分，url 可省略，空行忽略', () => {
    const parsed = parseSaveForm(
      form([
        ['kind', 'case'],
        ['intent', 'create'],
        [
          'sources',
          'Oxford IB Biology 2023, p.311 | https://example.com/a\n\n  Cambridge Guide  |\nStandalone label\n',
        ],
      ]),
    );

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.fields.sources).toEqual([
      { label: 'Oxford IB Biology 2023, p.311', url: 'https://example.com/a' },
      { label: 'Cambridge Guide' },
      { label: 'Standalone label' },
    ]);
  });

  it('sources 全空时不写该字段', () => {
    const parsed = parseSaveForm(form([['kind', 'case'], ['intent', 'create'], ['sources', '\n \n']]));

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.fields.sources).toBeUndefined();
  });

  it('exampleQ 由两个子输入合成', () => {
    const parsed = parseSaveForm(
      form([
        ['kind', 'case'],
        ['intent', 'create'],
        ['exampleQ.question', 'Why?'],
        ['exampleQ.answer', 'Because.'],
      ]),
    );

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.fields.exampleQ).toEqual({ question: 'Why?', answer: 'Because.' });
  });

  it('order 转成数字', () => {
    const parsed = parseSaveForm(
      form([['kind', 'help'], ['intent', 'create'], ['order', '3']]),
    );

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.fields.order).toBe(3);
  });

  it('正文块按 kind 的固定块名收集', () => {
    const parsed = parseSaveForm(
      form([
        ['kind', 'case'],
        ['intent', 'create'],
        ['Definition', 'D'],
        ['Diagram', 'G'],
        ['Background', 'B'],
        ['Mechanism', 'M'],
        ['Evidence', 'E'],
      ]),
    );

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.blocks).toEqual({ Definition: 'D', Diagram: 'G', Background: 'B', Mechanism: 'M', Evidence: 'E' });
  });

  it('resource 没有正文块', () => {
    const parsed = parseSaveForm(form([['kind', 'resource'], ['intent', 'create']]));

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.blocks).toEqual({});
  });
});

describe('parseSaveForm：图片', () => {
  it('空文件输入（浏览器会提交一个空文件）视为没有图片', () => {
    const data = form([['kind', 'case'], ['intent', 'create']]);
    data.append('imageFile', new File([], '', { type: 'application/octet-stream' }));

    const parsed = parseSaveForm(data);
    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.image).toBeNull();
    expect(parsed.fields.image).toBeUndefined();
  });

  it('未上传新文件时，隐藏字段里的现有图片名被保留（否则保存会清掉图片）', () => {
    const parsed = parseSaveForm(
      form([
        ['kind', 'case'],
        ['intent', 'update'],
        ['image', 'sample-existing.png'],
        ['imageAlt', 'alt'],
      ]),
    );

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.image).toBeNull();
    expect(parsed.fields.image).toBe('sample-existing.png');
    expect(parsed.fields.imageAlt).toBe('alt');
  });

  it('上传新文件时优先用新文件，且不写隐藏的旧图片名', () => {
    const data = form([
      ['kind', 'case'],
      ['intent', 'update'],
      ['image', 'sample-old.png'],
    ]);
    data.append('imageFile', new File([new Uint8Array([1, 2])], 'photo.png', { type: 'image/png' }));

    const parsed = parseSaveForm(data);
    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.image?.name).toBe('photo.png');
    expect(parsed.fields.image).toBeUndefined();
  });

  it('勾选移除图片时，图片与 image/imageAlt/caption 一并被丢弃', () => {
    const data = form([
      ['kind', 'case'],
      ['intent', 'update'],
      ['removeImage', 'on'],
      ['image', 'sample-old.png'],
      ['imageAlt', 'old alt'],
      ['caption', 'old caption'],
    ]);
    data.append('imageFile', new File([new Uint8Array([1])], 'photo.png', { type: 'image/png' }));

    const parsed = parseSaveForm(data);
    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.image).toBeNull();
    expect(parsed.fields.image).toBeUndefined();
    expect(parsed.fields.imageAlt).toBeUndefined();
    expect(parsed.fields.caption).toBeUndefined();
  });

  it('未勾选移除时，imageAlt 与 caption 正常保留', () => {
    const parsed = parseSaveForm(
      form([
        ['kind', 'case'],
        ['intent', 'update'],
        ['imageAlt', 'alt'],
        ['caption', 'caption'],
      ]),
    );

    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.fields.imageAlt).toBe('alt');
    expect(parsed.fields.caption).toBe('caption');
  });
});

describe('buildOptions', () => {
  it('选项取自分类表，保留其在文件中的顺序', () => {
    const options = buildOptions(reference(), null);

    expect(options.units).toEqual(['unit-placeholder']);
    expect(options.tags).toEqual(['ecology']);
    expect(options.functions).toEqual(['energy']);
    expect(options.conceptCategories).toEqual(['ecology']);
    expect(options.moleculeTypes).toEqual(['lipid', 'carb']);
  });

  it('subtype 选项由所选 type 决定', () => {
    expect(buildOptions(reference(), 'lipid').subtypes).toEqual(['phospholipid', 'steroid']);
    expect(buildOptions(reference(), 'carb').subtypes).toEqual([]);
    expect(buildOptions(reference(), null).subtypes).toEqual([]);
    expect(buildOptions(reference(), 'nope').subtypes).toEqual([]);
  });

  it('levels 与 resourceKinds 就是校验器用的那两个常量（同源，不可漂移）', () => {
    const options = buildOptions(reference(), null);

    expect(options.levels).toBe(LEVELS);
    expect(options.resourceKinds).toBe(RESOURCE_KINDS);
  });

  it('空分类表时全部选项为空数组而不是 undefined', () => {
    const options = buildOptions(emptyReference, null);

    expect(options.units).toEqual([]);
    expect(options.moleculeTypes).toEqual([]);
    expect(options.levels).toBe(LEVELS);
  });
});
