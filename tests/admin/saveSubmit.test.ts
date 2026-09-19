import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { submitSave } from '../../src/admin/saveSubmit.ts';
import { loadRepository } from '../../src/content-engine/load.ts';
import type { Entry } from '../../src/content-engine/types.ts';
import { entryHref } from '../../src/server/routes.ts';
import { searchEntries } from '../../src/server/search.ts';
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
      expect(result.failure.values.slug).toBe('sample-x');
      expect(result.failure.blocks.Definition).toBe('D');
      expect(result.failure.values.sources).toEqual([
        { label: 'Oxford', url: 'https://example.com/x' },
      ]);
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
