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

  it('remove-only：勾选移除且没选文件 → 删除语义（不写 image/imageAlt/caption）', () => {
    const parsed = parseSaveForm(
      form([
        ['kind', 'case'],
        ['intent', 'update'],
        ['removeImage', 'on'],
        ['image', 'sample-old.png'],
        ['imageAlt', 'old alt'],
        ['caption', 'old caption'],
      ]),
    );

    if ('error' in parsed) throw new Error('remove-only 应解析成功');
    expect(parsed.image).toBeNull();
    expect(parsed.fields.image).toBeUndefined();
    expect(parsed.fields.imageAlt).toBeUndefined();
    expect(parsed.fields.caption).toBeUndefined();
  });

  it('remove + 合法上传 → 可区分的 image_combination 失败（上传不能被静默丢弃）', () => {
    const data = form([
      ['kind', 'case'],
      ['intent', 'update'],
      ['removeImage', 'on'],
      ['image', 'sample-old.png'],
      ['imageAlt', 'old alt'],
      ['caption', 'old caption'],
      ['title', 'Kept title'],
      ['Definition', 'D'],
    ]);
    data.append('imageFile', new File([new Uint8Array([1])], 'photo.png', { type: 'image/png' }));

    const parsed = parseSaveForm(data);
    if (!('error' in parsed)) throw new Error('remove + 上传必须失败');
    expect(parsed.error).toBe('image_combination');
    expect(parsed.kind).toBe('case');
    expect(parsed.intent).toBe('update');
    // 已解析的输入原样退回：用户不用重填，调用方能给出可操作错误
    expect(parsed.fields?.title).toBe('Kept title');
    expect(parsed.blocks?.Definition).toBe('D');
    // 删除语义没有被执行，旧图的隐藏字段一个都没进 fields
    expect(parsed.fields?.image).toBeUndefined();
    expect(parsed.fields?.imageAlt).toBeUndefined();
    expect(parsed.fields?.caption).toBeUndefined();
  });

  it('remove + 0 字节空文件（有文件名）→ 同样 image_combination，不能当成没选文件', () => {
    const data = form([
      ['kind', 'case'],
      ['intent', 'update'],
      ['removeImage', 'on'],
      ['image', 'sample-old.png'],
      ['imageAlt', 'old alt'],
    ]);
    data.append('imageFile', new File([new Uint8Array(0)], 'empty.png', { type: 'image/png' }));

    const parsed = parseSaveForm(data);
    if (!('error' in parsed)) throw new Error('remove + 空文件不能静默成功');
    expect(parsed.error).toBe('image_combination');
  });

  it('未勾选移除时，命名的 0 字节文件仍解析为图片（交给 saveEntry 的 bad_image，不用 size 预筛）', () => {
    const data = form([['kind', 'case'], ['intent', 'create']]);
    data.append('imageFile', new File([new Uint8Array(0)], 'empty.png', { type: 'image/png' }));

    const parsed = parseSaveForm(data);
    if ('error' in parsed) throw new Error('should parse');
    expect(parsed.image?.name).toBe('empty.png');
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

describe('parseSaveForm：辅助键只按当前 kind 放行（ITEM-6 评审 S1 回归）', () => {
  function rejected(kind: Kind, entries: [string, string][]): { error: string; unknownFields?: string[] } {
    const parsed = parseSaveForm(form([['kind', kind], ['intent', 'create'], ...entries]));
    if (!('error' in parsed)) {
      throw new Error(`${kind} 带 ${entries.map(([key]) => key).join(' / ')} 不应解析成功`);
    }
    return parsed;
  }

  it.each([
    ['resource', 'imageFile'],
    ['help', 'imageFile'],
    ['resource', 'removeImage'],
    ['help', 'removeImage'],
    ['resource', 'exampleQ.question'],
    ['help', 'exampleQ.answer'],
  ] as [Kind, string][])('%s 带不适用键 %s → 拒绝并指出键名', (kind, key) => {
    expect(rejected(kind, [[key, 'x']])).toEqual({ error: 'field', unknownFields: [key] });
  });

  it('一次提交里的多个不适用键都被列出，一个都不丢', () => {
    expect(
      rejected('resource', [
        ['imageFile', 'x'],
        ['exampleQ.question', 'Q?'],
        ['removeImage', 'on'],
      ]),
    ).toEqual({
      error: 'field',
      unknownFields: ['imageFile', 'exampleQ.question', 'removeImage'],
    });

    // 重复键名只列一次，顺序仍按提交顺序
    expect(
      rejected('resource', [
        ['exampleQ.answer', 'A.'],
        ['exampleQ.answer', 'B.'],
        ['imageFile', 'x'],
      ]).unknownFields,
    ).toEqual(['exampleQ.answer', 'imageFile']);
  });

  it('其他 kind 的字段也同样拒绝（辅助键不放宽普通字段的白名单）', () => {
    expect(rejected('resource', [['level', 'BOTH'], ['units', 'x'], ['image', 'a.png']])).toEqual({
      error: 'field',
      unknownFields: ['level', 'units', 'image'],
    });
  });

  it('辅助键在适用它的 kind 上照常放行（修复不能变成一律拒绝）', () => {
    const parsed = parseSaveForm(
      form([
        ['kind', 'case'],
        ['intent', 'update'],
        ['_csrf', 'session-token'],
        ['exampleQ.question', 'Q?'],
        ['exampleQ.answer', 'A.'],
        ['removeImage', 'on'],
      ]),
    );
    if ('error' in parsed) throw new Error('case 的 exampleQ / removeImage 应被放行');
    expect(parsed.fields.exampleQ).toEqual({ question: 'Q?', answer: 'A.' });

    const uploaded = form([['kind', 'case'], ['intent', 'update']]);
    uploaded.append('imageFile', new File([], '', { type: 'application/octet-stream' }));
    const withFile = parseSaveForm(uploaded);
    if ('error' in withFile) throw new Error('case 的 imageFile 应被放行');
    expect(withFile.image).toBeNull();
  });

  it('author / updatedAt / sample 等服务端字段不得进入 fields（因此到不了 saveEntry）', () => {
    expect(
      rejected('case', [
        ['title', 'T'],
        ['author', 'mallory'],
        ['updatedAt', '2026-01-01'],
        ['sample', 'false'],
      ]),
    ).toEqual({
      error: 'field',
      unknownFields: ['author', 'updatedAt', 'sample'],
    });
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
