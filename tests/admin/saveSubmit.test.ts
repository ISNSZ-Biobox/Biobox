import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { submitSave } from '../../src/admin/saveSubmit.ts';
import { loadRepository } from '../../src/content-engine/load.ts';
import type { Entry } from '../../src/content-engine/types.ts';
import { entryHref } from '../../src/server/routes.ts';
import { searchEntries } from '../../src/server/search.ts';
import { saveEntry, type SaveDraft } from '../../src/server/writeback.ts';
import { makeWorld, runGit, type World } from '../git-world.ts';

function submit(entries: [string, string][], image?: File, removeImage = false): FormData {
  const form = new FormData();
  form.append('_csrf', 'biobox-admin');
  for (const [key, value] of entries) form.append(key, value);
  if (image !== undefined) form.append('imageFile', image);
  if (removeImage) form.append('removeImage', 'on');
  return form;
}

/** 带图片的合法表单：按 DEC-2，有 image 就必须有 imageAlt。 */
function validCaseWithImage(slug: string, intent: 'create' | 'update'): [string, string][] {
  return [...validCase(slug, intent), ['imageAlt', 'A labelled diagram']];
}

function validCase(slug: string, intent: 'create' | 'update'): [string, string][] {
  return [
    ['intent', intent],
    ['kind', 'case'],
    ['slug', slug],
    ['title', 'Case title'],
    ['level', 'BOTH'],
    ['units', 'unit-placeholder'],
    ['tags', 'ecology'],
    ['sources', 'Oxford | https://example.com/x'],
    ['exampleQ.question', 'Q?'],
    ['exampleQ.answer', 'A.'],
    ['Definition', 'D'],
    ['Diagram', 'G'],
    ['Background', 'B'],
    ['Mechanism', 'M'],
    ['Evidence', 'E'],
  ];
}

async function inWorld<T>(body: (world: World) => Promise<T>): Promise<T> {
  const world = makeWorld();
  try {
    return await body(world);
  } finally {
    world.restore();
  }
}

describe('submitSave：成功路径', () => {
  it('新建 → 跳转到该词条的编辑页，文件与提交都落盘', async () => {
    await inWorld(async (world) => {
      const result = await submitSave(submit(validCase('sample-new', 'create')), 'alice', null);

      expect(result).toEqual({ kind: 'saved', redirect: '/admin/edit/case/sample-new' });
      expect(
        readFileSync(join(world.contentRoot, 'case', 'sample-new.md'), 'utf8'),
      ).toContain('Case title');
      expect(runGit(['log', '-1', '--format=%s'], world.repo).trim()).toBe(
        'content(case/sample-new): create by alice',
      );
      expect(world.dirty()).toBe('');
    });
  });

  it('修改 → 同样落在编辑页', async () => {
    await inWorld(async (world) => {
      await submitSave(submit(validCase('sample-new', 'create')), 'alice', null);
      const changed = validCase('sample-new', 'update');
      const result = await submitSave(submit(changed), 'bob', null);

      expect(result).toEqual({ kind: 'saved', redirect: '/admin/edit/case/sample-new' });
      expect(runGit(['log', '-1', '--format=%s'], world.repo).trim()).toBe(
        'content(case/sample-new): update by bob',
      );
    });
  });

  it('合法图片随内容一起提交', async () => {
    await inWorld(async (world) => {
      const image = new File([new Uint8Array([4, 5, 6])], 'photo.png', { type: 'image/png' });
      const result = await submitSave(
        submit(validCaseWithImage('sample-photo', 'create'), image),
        'alice',
        null,
      );

      expect(result.kind).toBe('saved');
      expect([...readFileSync(join(world.imagesRoot, 'sample-photo.png'))]).toEqual([4, 5, 6]);
      expect(loadRepository(world.contentRoot).bySlug.get('sample-photo')?.image).toBe(
        'sample-photo.png',
      );
    });
  });
});

describe('submitSave：被拒路径（保留输入）', () => {
  it('缺必填字段 → 错误挂在该字段上，并保留所有已填值', async () => {
    await inWorld(async () => {
      const entries = validCase('sample-x', 'create').filter(([key]) => key !== 'title');
      const result = await submitSave(submit(entries), 'alice', null);

      expect(result.kind).toBe('rejected');
      if (result.kind !== 'rejected') return;
      expect(result.failure.errors.title).toBe('Title is required.');
      expect(result.failure.removeImage).toBe(false);
      expect(result.failure.values.slug).toBe('sample-x');
      expect(result.failure.blocks.Definition).toBe('D');
      expect(result.failure.values.sources).toEqual([
        { label: 'Oxford', url: 'https://example.com/x' },
      ]);
    });
  });

  // I1 后续：remove-only + 其它字段错误时，失败必须带上「移除图片」意图。否则 PRG 回填编辑页
  // 后复选框被重置，用户改完必填字段再次提交会静默保留旧图。
  it('remove-only 但缺必填字段 → 拒绝并保留 removeImage 意图，图片未被删除', async () => {
    await inWorld(async (world) => {
      const image = new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' });
      await submitSave(
        submit(validCaseWithImage('sample-remove-kept', 'create'), image),
        'alice',
        null,
      );
      const imagePath = join(world.imagesRoot, 'sample-remove-kept.png');
      const before = [...readFileSync(imagePath)];

      const entries = validCase('sample-remove-kept', 'update').filter(([key]) => key !== 'title');
      const result = await submitSave(
        submit(entries, undefined, true),
        'alice',
        'sample-remove-kept.png',
      );

      expect(result.kind).toBe('rejected');
      if (result.kind !== 'rejected') return;
      expect(result.failure.errors.title).toBe('Title is required.');
      // 复选框回填依据：意图仍为移除，且编辑页仍能显示当前图片。
      expect(result.failure.removeImage).toBe(true);
      expect(result.failure.currentImage).toBe('sample-remove-kept.png');
      // 校验失败发生在写入之前：图片一字未动。
      expect([...readFileSync(imagePath)]).toEqual(before);
    });
  });

  it('新建时 slug 已占用 → 拒绝且不覆盖原文件', async () => {
    await inWorld(async (world) => {
      await submitSave(submit(validCase('sample-dup', 'create')), 'alice', null);
      const before = readFileSync(join(world.contentRoot, 'case', 'sample-dup.md'), 'utf8');
      const commits = world.commits();

      const result = await submitSave(submit(validCase('sample-dup', 'create')), 'alice', null);

      expect(result.kind).toBe('rejected');
      if (result.kind !== 'rejected') return;
      expect(result.failure.errors.slug).toContain('already used');
      expect(result.redirectTo).toBe('/admin/new/case');
      expect(readFileSync(join(world.contentRoot, 'case', 'sample-dup.md'), 'utf8')).toBe(before);
      expect(world.commits()).toBe(commits);
    });
  });

  it('修改不存在的词条 → 拒绝，跳回它的编辑页', async () => {
    await inWorld(async () => {
      const result = await submitSave(submit(validCase('sample-ghost', 'update')), 'alice', null);

      expect(result.kind).toBe('rejected');
      if (result.kind !== 'rejected') return;
      expect(result.redirectTo).toBe('/admin/edit/case/sample-ghost');
      expect(result.failure.errors.form).toContain('no longer exists');
    });
  });

  it('越权字段（case 带 type）→ 不落盘、不静默丢弃，按 DEC-2 拒绝', async () => {
    await inWorld(async (world) => {
      const before = world.commits();
      const entries = [...validCase('sample-bad', 'create'), ['type', 'lipid']] as [string, string][];
      const result = await submitSave(submit(entries), 'alice', null);

      expect(result).toEqual({ kind: 'unreadable' });
      expect(world.dirty()).toBe('');
      expect(world.commits()).toBe(before);
    });
  });

  it('resource 夹带 imageFile（本 kind 不适用的辅助键）→ 整份拒绝且不落盘，不再静默丢弃', async () => {
    await inWorld(async (world) => {
      const before = world.commits();
      const entries: [string, string][] = [
        ['intent', 'create'],
        ['kind', 'resource'],
        ['slug', 'sample-res-extra'],
        ['title', 'Resource title'],
        ['resourceKind', 'book'],
        ['url', 'https://example.com/book'],
        ['why', 'Why.'],
        ['imageFile', 'stray'],
      ];
      const result = await submitSave(submit(entries), 'alice', null);

      expect(result).toEqual({ kind: 'unreadable' });
      expect(existsSync(join(world.contentRoot, 'resource', 'sample-res-extra.md'))).toBe(false);
      expect(world.commits()).toBe(before);
      expect(world.dirty()).toBe('');
    });
  });

  it('图片扩展名非法 → 拒绝并说明原因', async () => {
    await inWorld(async () => {
      const image = new File([new Uint8Array([1])], 'photo.svg', { type: 'image/svg+xml' });
      const result = await submitSave(submit(validCase('sample-img', 'create'), image), 'alice', null);

      expect(result.kind).toBe('rejected');
      if (result.kind !== 'rejected') return;
      expect(result.failure.errors.form).toContain('png, jpg');
    });
  });
});

describe('submitSave：不可读的提交', () => {
  it('kind 非法 → unreadable，端点据此返回 400', async () => {
    await inWorld(async () => {
      expect(await submitSave(submit([['kind', 'nope'], ['intent', 'create']]), 'alice', null)).toEqual({
        kind: 'unreadable',
      });
    });
  });
});

describe('submitSave：五种内容类型全覆盖', () => {
  const TERM_BASE = (kind: string, slug: string): [string, string][] => [
    ['intent', 'create'],
    ['kind', kind],
    ['slug', slug],
    ['title', `${kind} title`],
    ['level', 'BOTH'],
    ['units', 'unit-placeholder'],
    ['tags', 'ecology'],
    ['sources', 'Oxford | https://example.com/x'],
    ['exampleQ.question', 'Q?'],
    ['exampleQ.answer', 'A.'],
  ];

  const CASES: [string, [string, string][]][] = [
    [
      'molecule（carb：不得带 subtype）',
      [...TERM_BASE('molecule', 'sample-mol'), ['type', 'carb'], ['functions', 'energy'], ['Definition', 'D'], ['Diagram', 'G']],
    ],
    [
      'concept',
      [...TERM_BASE('concept', 'sample-con'), ['category', 'ecology'], ['Definition', 'D'], ['Diagram', 'G']],
    ],
    [
      'case',
      [...TERM_BASE('case', 'sample-cas'), ['Definition', 'D'], ['Diagram', 'G'], ['Background', 'B'], ['Mechanism', 'M'], ['Evidence', 'E']],
    ],
    [
      'resource（无正文块）',
      [['intent', 'create'], ['kind', 'resource'], ['slug', 'sample-res'], ['title', 'Resource title'], ['resourceKind', 'book'], ['url', 'https://example.com/book'], ['why', 'Why.']],
    ],
    [
      'help',
      [['intent', 'create'], ['kind', 'help'], ['slug', 'sample-hlp'], ['title', 'Help title'], ['order', '1'], ['Answer', 'Yes.']],
    ],
  ];

  it.each(CASES)('%s → 保存成功且能被读回', async (_label, entries) => {
    await inWorld(async (world) => {
      const result = await submitSave(submit(entries), 'alice', null);

      expect(result.kind).toBe('saved');
      if (result.kind !== 'saved') return;
      const slug = entries.find(([key]) => key === 'slug')?.[1] ?? '';
      expect(result.redirect).toBe(`/admin/edit/${entries[1]?.[1]}/${slug}`);
      expect(loadRepository(world.contentRoot).bySlug.has(slug)).toBe(true);
      expect(world.dirty()).toBe('');
    });
  });
});

describe('submitSave：保存之后的可见性', () => {
  it('保存后能被读取路径解析出前台要用的形状（标题与链接）', async () => {
    await inWorld(async (world) => {
      await submitSave(submit(validCase('sample-visible', 'create')), 'alice', null);

      const entry = loadRepository(world.contentRoot).bySlug.get('sample-visible');
      expect(entry?.title).toBe('Case title');
      expect(entryHref(entry as Entry)).toBe('/case-studies/sample-visible');
    });
  });

  it('保存后同一进程内立即可被搜索命中（真实索引链路）', async () => {
    await inWorld(async () => {
      const entries = validCase('sample-findable', 'create').map(
        ([key, value]) => [key, key === 'title' ? 'Zebra migration study' : value] as [string, string],
      );

      await submitSave(submit(entries), 'alice', null);

      expect(searchEntries('zebra').map((hit) => hit.slug)).toContain('sample-findable');
    });
  });
});

describe('submitSave：图片的引用与清理（DEC-12 无孤儿图片）', () => {
  const png = (): File => new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' });

  it('上传图片 → 词条必须引用它，不能只是文件落盘', async () => {
    await inWorld(async (world) => {
      const result = await submitSave(
        submit(validCaseWithImage('sample-img-ref', 'create'), png()),
        'alice',
        null,
      );

      expect(result.kind).toBe('saved');
      expect(existsSync(join(world.imagesRoot, 'sample-img-ref.png'))).toBe(true);
      expect(loadRepository(world.contentRoot).bySlug.get('sample-img-ref')?.image).toBe(
        'sample-img-ref.png',
      );
    });
  });

  it('移除图片 → 旧图片文件被删除，且删除随内容一起提交', async () => {
    await inWorld(async (world) => {
      await submitSave(submit(validCaseWithImage('sample-drop-img', 'create'), png()), 'alice', null);
      expect(existsSync(join(world.imagesRoot, 'sample-drop-img.png'))).toBe(true);

      const result = await submitSave(
        submit(validCase('sample-drop-img', 'update'), undefined, true),
        'alice',
        'sample-drop-img.png',
      );

      expect(result.kind).toBe('saved');
      expect(existsSync(join(world.imagesRoot, 'sample-drop-img.png'))).toBe(false);
      expect(loadRepository(world.contentRoot).bySlug.get('sample-drop-img')?.image).toBeNull();
      expect(runGit(['show', '--stat', '--format=%s', 'HEAD'], world.repo)).toContain(
        'sample-drop-img.png',
      );
      expect(world.dirty()).toBe('');
    });
  });

  it('换成不同扩展名 → 旧扩展名文件被清理，不留孤儿', async () => {
    await inWorld(async (world) => {
      await submitSave(submit(validCaseWithImage('sample-ext', 'create'), png()), 'alice', null);

      const jpg = new File([new Uint8Array([7, 7])], 'photo.jpg', { type: 'image/jpeg' });
      const result = await submitSave(
        submit(validCaseWithImage('sample-ext', 'update'), jpg),
        'alice',
        'sample-ext.png',
      );

      expect(result.kind).toBe('saved');
      expect(existsSync(join(world.imagesRoot, 'sample-ext.png'))).toBe(false);
      expect(existsSync(join(world.imagesRoot, 'sample-ext.jpg'))).toBe(true);
      expect(loadRepository(world.contentRoot).bySlug.get('sample-ext')?.image).toBe('sample-ext.jpg');
      expect(world.dirty()).toBe('');
    });
  });
});

// I1：removeImage 与 imageFile 同时提交是歧义组合。旧实现先按 removeImage 跳过 image 字段，
// 又把上传静默丢弃——用户以为换了图，实际只删了旧图。修复后必须明确拒绝且不动任何文件。
describe('submitSave：删除与上传同时提交必须明确拒绝（I1）', () => {
  const png = (): File => new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' });
  const emptyPng = (): File => new File([new Uint8Array(0)], 'empty.png', { type: 'image/png' });

  const createWithImage = (slug: string) =>
    submitSave(submit(validCaseWithImage(slug, 'create'), png()), 'alice', null);

  it('remove + 合法上传 → rejected：错误挂在 image 上，values/blocks 保留，旧图与内容一字未动', async () => {
    await inWorld(async (world) => {
      await createWithImage('sample-combo');
      const commits = world.commits();
      const entryBefore = readFileSync(join(world.contentRoot, 'case', 'sample-combo.md'), 'utf8');
      const imageBefore = [...readFileSync(join(world.imagesRoot, 'sample-combo.png'))];

      const result = await submitSave(
        submit(validCase('sample-combo', 'update'), png(), true),
        'alice',
        'sample-combo.png',
      );

      expect(result.kind).toBe('rejected');
      if (result.kind !== 'rejected') return;
      expect(result.failure.errors.image).toContain('not both');
      expect(result.failure.errors.image).toContain('Nothing was saved');
      expect(result.redirectTo).toBe('/admin/edit/case/sample-combo');
      // 不会把用户提交的字段/正文折成空表单
      expect(result.failure.values.title).toBe('Case title');
      expect(result.failure.blocks.Definition).toBe('D');
      // 没有副作用：没有新提交，内容与图片都没动
      expect(world.commits()).toBe(commits);
      expect(world.dirty()).toBe('');
      expect(readFileSync(join(world.contentRoot, 'case', 'sample-combo.md'), 'utf8')).toBe(entryBefore);
      expect([...readFileSync(join(world.imagesRoot, 'sample-combo.png'))]).toEqual(imageBefore);
    });
  });

  it('remove + 0 字节空文件 → 明确组合错误，不能静默成功，也不产生提交', async () => {
    await inWorld(async (world) => {
      await createWithImage('sample-combo-empty');
      const commits = world.commits();
      const entryBefore = readFileSync(
        join(world.contentRoot, 'case', 'sample-combo-empty.md'),
        'utf8',
      );

      const result = await submitSave(
        submit(validCase('sample-combo-empty', 'update'), emptyPng(), true),
        'alice',
        'sample-combo-empty.png',
      );

      expect(result.kind).toBe('rejected');
      if (result.kind !== 'rejected') return;
      // 空文件必须被明确处理：要么组合错误，要么 bad_image；唯独不能既不报错也不改图
      expect(result.failure.errors.image ?? result.failure.errors.form).toMatch(
        /not both|not empty/,
      );
      expect(world.commits()).toBe(commits);
      expect(world.dirty()).toBe('');
      expect(readFileSync(join(world.contentRoot, 'case', 'sample-combo-empty.md'), 'utf8')).toBe(
        entryBefore,
      );
      expect(existsSync(join(world.imagesRoot, 'sample-combo-empty.png'))).toBe(true);
    });
  });
});

// 0 字节图片曾与「根本没选文件」不可区分：parseForm 用 `size > 0` 预筛，把空文件降级成「没上传」，
// 于是 writeback 的空文件校验够不着，保存照常成功——用户既拿不到提示，还会多出一条提交。
// 以下用例锁住修复后的行为：空文件必须被明确拒绝，而「没选文件」必须仍能正常保存。
describe('submitSave：0 字节图片必须被拒绝（2026-09-19-empty-image-upload-silently-ignored）', () => {
  const emptyPng = (): File => new File([new Uint8Array(0)], 'empty.png', { type: 'image/png' });
  const png = (): File => new File([new Uint8Array([1, 2, 3])], 'photo.png', { type: 'image/png' });
  const EMPTY_REASON = 'not empty';

  it('编辑时上传 0 字节图片 → 拒绝并说明原因，不落盘、不产生提交、旧图原样保留', async () => {
    await inWorld(async (world) => {
      await submitSave(submit(validCaseWithImage('sample-empty', 'create'), png()), 'alice', null);
      const commits = world.commits();
      const entryBefore = readFileSync(join(world.contentRoot, 'case', 'sample-empty.md'), 'utf8');
      const imageBefore = [...readFileSync(join(world.imagesRoot, 'sample-empty.png'))];

      const result = await submitSave(
        submit(validCaseWithImage('sample-empty', 'update'), emptyPng()),
        'alice',
        'sample-empty.png',
      );

      expect(result.kind).toBe('rejected');
      if (result.kind !== 'rejected') return;
      expect(result.failure.errors.form).toContain(EMPTY_REASON);
      expect(result.failure.errors.form).toContain('png, jpg');
      expect(result.redirectTo).toBe('/admin/edit/case/sample-empty');
      // 报告里的两个现象都必须消失：没有新提交，内容与图片一字未动
      expect(world.commits()).toBe(commits);
      expect(world.dirty()).toBe('');
      expect(readFileSync(join(world.contentRoot, 'case', 'sample-empty.md'), 'utf8')).toBe(entryBefore);
      expect([...readFileSync(join(world.imagesRoot, 'sample-empty.png'))]).toEqual(imageBefore);
    });
  });

  it('新建时上传 0 字节图片 → 同样拒绝（不依赖 image 隐藏域存在）', async () => {
    await inWorld(async (world) => {
      const commits = world.commits();

      const result = await submitSave(
        submit(validCase('sample-empty-new', 'create'), emptyPng()),
        'alice',
        null,
      );

      expect(result.kind).toBe('rejected');
      if (result.kind !== 'rejected') return;
      expect(result.failure.errors.form).toContain(EMPTY_REASON);
      expect(result.redirectTo).toBe('/admin/new/case');
      expect(existsSync(join(world.contentRoot, 'case', 'sample-empty-new.md'))).toBe(false);
      expect(existsSync(join(world.imagesRoot, 'sample-empty-new.png'))).toBe(false);
      expect(world.commits()).toBe(commits);
    });
  });

  it('成对保护：没选文件时仍正常保存，旧图保留（修复不能把正常路径也当成非法）', async () => {
    await inWorld(async (world) => {
      await submitSave(submit(validCaseWithImage('sample-keep', 'create'), png()), 'alice', null);
      expect(existsSync(join(world.imagesRoot, 'sample-keep.png'))).toBe(true);

      const result = await submitSave(
        submit([...validCaseWithImage('sample-keep', 'update'), ['image', 'sample-keep.png']]),
        'alice',
        'sample-keep.png',
      );

      expect(result.kind).toBe('saved');
      expect(existsSync(join(world.imagesRoot, 'sample-keep.png'))).toBe(true);
      expect(loadRepository(world.contentRoot).bySlug.get('sample-keep')?.image).toBe('sample-keep.png');
      expect(world.dirty()).toBe('');
    });
  });

  it('bad_image 的完整触发面：空文件、非法扩展名、大写扩展名、双后缀、无扩展名都被拒且都不落盘', async () => {
    await inWorld(async (world) => {
      const commits = world.commits();
      const rejected: [string, File][] = [
        ['空文件', new File([new Uint8Array(0)], 'empty.png', { type: 'image/png' })],
        ['非法扩展名', new File([new Uint8Array([1])], 'vector.svg', { type: 'image/svg+xml' })],
        ['大写扩展名', new File([new Uint8Array([1])], 'PHOTO.PNG', { type: 'image/png' })],
        ['双后缀', new File([new Uint8Array([1])], 'double.png.jpg', { type: 'image/jpeg' })],
        ['无扩展名', new File([new Uint8Array([1])], 'noextension', { type: 'image/png' })],
      ];

      for (const [label, file] of rejected) {
        const result = await submitSave(submit(validCase('sample-face', 'create'), file), 'alice', null);
        expect(result.kind, `${label}（${file.name}）应被拒绝`).toBe('rejected');
        if (result.kind !== 'rejected') continue;
        expect(result.failure.errors.form, `${label} 的文案`).toContain('png, jpg');
      }

      expect(existsSync(join(world.contentRoot, 'case', 'sample-face.md'))).toBe(false);
      expect(world.commits()).toBe(commits);
      expect(world.dirty()).toBe('');
    });
  });

  it('超过 1 MB 的图片仍然被拒（image_too_large），且不落盘、不提交', async () => {
    await inWorld(async (world) => {
      const commits = world.commits();
      const big = new File([new Uint8Array(1024 * 1024 + 1)], 'big.png', { type: 'image/png' });

      const result = await submitSave(submit(validCase('sample-big', 'create'), big), 'alice', null);

      expect(result.kind).toBe('rejected');
      if (result.kind !== 'rejected') return;
      expect(result.failure.errors.form).toBe('The image is larger than 1 MB.');
      expect(existsSync(join(world.contentRoot, 'case', 'sample-big.md'))).toBe(false);
      expect(world.commits()).toBe(commits);
      expect(world.dirty()).toBe('');
    });
  });

  it('两路径一致：同一个 0 字节文件，HTML 表单路径与 API 路径都必须给出 bad_image', async () => {
    await inWorld(async (world) => {
      const viaForm = await submitSave(
        submit(validCase('sample-parity', 'create'), emptyPng()),
        'alice',
        null,
      );
      expect(viaForm.kind).toBe('rejected');

      const apiDraft: SaveDraft = {
        kind: 'case',
        intent: 'create',
        fields: {
          title: 'Parity case',
          slug: 'sample-parity',
          kind: 'case',
          units: ['unit-placeholder'],
          level: 'BOTH',
          tags: ['ecology'],
          sources: [{ label: 'Oxford IB Biology 2023, p.311' }],
          exampleQ: { question: 'Why?', answer: 'Because.' },
        },
        blocks: { Definition: 'D', Diagram: 'G', Background: 'B', Mechanism: 'M', Evidence: 'E' },
        image: { fileName: 'empty.png', bytes: new Uint8Array(0) },
      };

      expect(
        await saveEntry(apiDraft, 'alice', {
          repoRoot: world.repo,
          contentRoot: world.contentRoot,
          imagesRoot: world.imagesRoot,
        }),
      ).toEqual({
        ok: false,
        status: 415,
        code: 'bad_image',
      });
    });
  });
});
