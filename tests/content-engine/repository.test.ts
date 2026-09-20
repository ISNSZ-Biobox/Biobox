import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { ValidationError } from '../../src/content-engine/errors.ts';
import { loadRepository, type ContentRepository } from '../../src/content-engine/load.ts';
import { isReferenceEmpty } from '../../src/content-engine/reference.ts';
import { IMAGE_MAX_BYTES, KINDS } from '../../src/content-engine/types.ts';
import { tempContentDir } from '../helpers.ts';
import {
  FIXTURE_CASE_SLUG,
  FIXTURE_SLUGS,
  fixtureEntryFile,
  fixtureFiles,
  makeEmptyKindDirs,
  makeFixtureWorld,
} from '../fixtures/content.ts';

// F-06：协议测试读 tests/fixtures/ 里自己定义的临时仓库；真实 content/ 只剩不假设
// 条目数量、不假设 sample slug 的冒烟测试，样例退役/替换后不会连带失败。
const CASE_IMAGE = `${FIXTURE_CASE_SLUG}.png`;

let repository: ContentRepository;

beforeAll(() => {
  const world = makeFixtureWorld(
    fixtureFiles({ case: { image: CASE_IMAGE, imageAlt: 'A labelled diagram' } }),
  );
  writeFileSync(join(world.imagesRoot, CASE_IMAGE), new Uint8Array([1, 2, 3]));
  repository = loadRepository(world.contentDir);
});

describe('fixture 内容仓库：读取协议与值域', () => {
  it('五个 kind 各一条 fixture 全部读入且都标为样例', () => {
    expect(repository.entries.map((entry) => entry.kind).sort()).toEqual([...KINDS].sort());
    expect(repository.entries).toHaveLength(KINDS.length);
    expect(repository.samples).toHaveLength(KINDS.length);
    expect(repository.entries.every((entry) => entry.sample)).toBe(true);
  });

  it('每类恰好一条，bySlug 覆盖全部 fixture', () => {
    for (const kind of KINDS) {
      expect(repository.entries.filter((entry) => entry.kind === kind)).toHaveLength(1);
    }
    for (const slug of Object.values(FIXTURE_SLUGS)) {
      expect(repository.bySlug.has(slug)).toBe(true);
    }
    expect(repository.bySlug.size).toBe(repository.entries.length);
  });

  it('fixture case 的图片存在，definition 由正文 Definition 块推出', () => {
    const entry = repository.bySlug.get(FIXTURE_CASE_SLUG);
    expect(entry?.image).toBe(CASE_IMAGE);
    expect(entry?.definition).toBe('Sample text.');
  });

  it('锁表后按分类表校验值域（ITEM-2 生效）', () => {
    expect(repository.reference.units.has('unit-placeholder')).toBe(true);
    expect(repository.reference.moleculeTypeSubtypes.get('lipid')).toEqual([
      'phospholipid',
      'steroid',
    ]);
    expect(repository.reference.moleculeTypeSubtypes.get('carb')).toEqual([]);
    expect(repository.reference.tags.has('ecology')).toBe(true);
  });
});

describe('真实仓库内容（content/）冒烟（不假设数量与 slug）', () => {
  it('可加载：entries / bySlug / samples 自洽，路径落在对应 kind 目录', () => {
    const real = loadRepository('content');

    expect(real.bySlug.size).toBe(real.entries.length);
    expect(real.samples).toHaveLength(real.entries.filter((entry) => entry.sample).length);
    expect(real.samples.every((entry) => entry.sample)).toBe(true);

    for (const entry of real.entries) {
      expect(entry.path.startsWith(`content/${entry.kind}/`), entry.path).toBe(true);
    }
  });
});

describe('空内容仓库（五个目录缺失或为空）', () => {
  it('五个 kind 目录缺失 → 空仓库、空 reference、不抛错', () => {
    const empty = loadRepository(tempContentDir({}));

    expect(empty.entries).toEqual([]);
    expect(empty.samples).toEqual([]);
    expect(empty.bySlug.size).toBe(0);
    expect(isReferenceEmpty(empty.reference)).toBe(true);
  });

  it('五个 kind 目录存在但为空 → 空仓库且不抛错', () => {
    const empty = loadRepository(makeEmptyKindDirs());

    expect(empty.entries).toEqual([]);
    expect(empty.samples).toEqual([]);
    expect(empty.bySlug.size).toBe(0);
  });
});

describe('分类表本身（DEC-3）', () => {
  it('值不在表内的样例 → 报出字段名', () => {
    const directory = tempContentDir({
      'taxonomy.json':
        '{"units":[],"moleculeTypes":[],"functions":[],"conceptCategories":[],"tags":["ecology"],"levels":[],"resourceKinds":[],"classes":[]}',
      'case/sample-a.md': fixtureEntryFile('case', { slug: 'sample-a', tags: ['not-in-table'] }),
    });
    expect(() => loadRepository(directory)).toThrowError(/字段 tags/);
  });

  it('taxonomy 缺任一阵列 → 报出缺失项', () => {
    const directory = tempContentDir({
      'taxonomy.json': '{"units":[],"moleculeTypes":[]}',
    });
    expect(() => loadRepository(directory)).toThrowError(/taxonomy\.functions/);
  });
});

describe('跨文件规则', () => {
  it('slug 跨类型重复 → 报 slug', () => {
    const directory = tempContentDir({
      'case/sample-a.md': fixtureEntryFile('case', { slug: 'sample-a' }),
      'concept/sample-a.md': fixtureEntryFile('concept', { slug: 'sample-a' }),
    });
    expect(() => loadRepository(directory)).toThrowError(ValidationError);
  });

  it('help order 重复 → 报 order', () => {
    const directory = tempContentDir({
      'help/sample-a.md': fixtureEntryFile('help', { slug: 'sample-a', order: 1 }),
      'help/sample-b.md': fixtureEntryFile('help', { slug: 'sample-b', order: 1 }),
    });
    expect(() => loadRepository(directory)).toThrowError(ValidationError);
  });

  it('样例超过 10 份 → 报 sample', () => {
    const files: Record<string, string> = {};
    for (let index = 0; index < 11; index += 1) {
      const slug = `sample-case-${index}`;
      files[`case/${slug}.md`] = fixtureEntryFile('case', { slug });
    }
    const directory = tempContentDir(files);
    expect(() => loadRepository(directory)).toThrowError(ValidationError);
  });
});

// ITEM-1 change review 2.2：图片存在性与 ≤1MB 不能只在写回路径检查。
// 读取路径（loadRepository）同样 fail loud：缺图 / 超限 / 不是普通文件都让整个 load 抛错。
describe('图片引用在读取路径也被校验（ITEM-1 2.2）', () => {
  const slug = 'sample-image';
  const imageName = `${slug}.png`;
  const withImage = (): string =>
    fixtureEntryFile('case', { slug, image: imageName, imageAlt: 'A labelled diagram' });

  const entryPathOf = (directory: string): string =>
    relative(process.cwd(), join(directory, 'case', `${slug}.md`));

  function loadFailure(directory: string, imagesRoot: string): ValidationError | undefined {
    try {
      loadRepository(directory, { imagesRoot });
      return undefined;
    } catch (error) {
      return error as ValidationError;
    }
  }

  it('引用的图片不存在 → ValidationError（field=image，消息含条目路径）', () => {
    const directory = tempContentDir({ [`case/${slug}.md`]: withImage() });
    const caught = loadFailure(directory, mkdtempSync(join(tmpdir(), 'biobox-images-')));

    expect(caught).toBeInstanceOf(ValidationError);
    expect(caught?.field).toBe('image');
    expect(caught?.source).toBe(entryPathOf(directory));
    expect(caught?.message).toContain(entryPathOf(directory));
    expect(caught?.message).toContain(imageName);
    expect(caught?.message).toMatch(/不存在/);
  });

  it('图片超过 1MB → ValidationError，消息含实际字节数', () => {
    const directory = tempContentDir({ [`case/${slug}.md`]: withImage() });
    const imagesRoot = mkdtempSync(join(tmpdir(), 'biobox-images-'));
    const size = IMAGE_MAX_BYTES + 1;
    writeFileSync(join(imagesRoot, imageName), new Uint8Array(size));

    const caught = loadFailure(directory, imagesRoot);

    expect(caught).toBeInstanceOf(ValidationError);
    expect(caught?.field).toBe('image');
    expect(caught?.message).toContain(String(size));
  });
  it('图片是 0 字节 → ValidationError，消息含实际字节数（与写侧 415 空文件判定对齐）', () => {
    const directory = tempContentDir({ [`case/${slug}.md`]: withImage() });
    const imagesRoot = mkdtempSync(join(tmpdir(), 'biobox-images-'));
    writeFileSync(join(imagesRoot, imageName), new Uint8Array(0));

    const caught = loadFailure(directory, imagesRoot);

    expect(caught).toBeInstanceOf(ValidationError);
    expect(caught?.field).toBe('image');
    expect(caught?.message).toContain(imageName);
    expect(caught?.message).toMatch(/0 字节/);
  });

  it('图片路径是目录 → ValidationError（不是普通文件）', () => {
    const directory = tempContentDir({ [`case/${slug}.md`]: withImage() });
    const imagesRoot = mkdtempSync(join(tmpdir(), 'biobox-images-'));
    mkdirSync(join(imagesRoot, imageName));

    const caught = loadFailure(directory, imagesRoot);

    expect(caught).toBeInstanceOf(ValidationError);
    expect(caught?.field).toBe('image');
    expect(caught?.message).toMatch(/不是普通文件/);
  });

  it('合法图片（含恰好 1MB 边界）通过', () => {
    const directory = tempContentDir({ [`case/${slug}.md`]: withImage() });
    const imagesRoot = mkdtempSync(join(tmpdir(), 'biobox-images-'));

    writeFileSync(join(imagesRoot, imageName), new Uint8Array([1, 2, 3]));
    expect(loadRepository(directory, { imagesRoot }).bySlug.get(slug)?.image).toBe(imageName);

    writeFileSync(join(imagesRoot, imageName), new Uint8Array(IMAGE_MAX_BYTES));
    expect(loadRepository(directory, { imagesRoot }).bySlug.get(slug)?.image).toBe(imageName);
  });

  it('默认 imagesRoot 解析为 contentDir 同级的 public/images（DEC-9 拓扑）', () => {
    const root = mkdtempSync(join(tmpdir(), 'biobox-world-'));
    const contentDir = join(root, 'content');
    mkdirSync(join(contentDir, 'case'), { recursive: true });
    writeFileSync(join(contentDir, 'case', `${slug}.md`), withImage(), 'utf8');
    mkdirSync(join(root, 'public', 'images'), { recursive: true });
    writeFileSync(join(root, 'public', 'images', imageName), new Uint8Array([1, 2, 3]));

    expect(loadRepository(contentDir).bySlug.get(slug)?.image).toBe(imageName);
  });
});

// B1：YAML 显式 null（`image:` / `url: null`）必须与「字段未提供」区分开；读取路径同样 fail loud，
// 否则坏值会一路静默到前台。
describe('YAML null 语义在读取路径也 fail loud（B1）', () => {
  function loadFailure(directory: string): ValidationError | undefined {
    try {
      loadRepository(directory);
      return undefined;
    } catch (error) {
      return error as ValidationError;
    }
  }

  it('image: null → ValidationError（field=image，消息含条目路径）', () => {
    const directory = tempContentDir({
      'case/sample-null-image.md': fixtureEntryFile('case', {
        slug: 'sample-null-image',
        image: null,
      }),
    });

    const caught = loadFailure(directory);
    expect(caught).toBeInstanceOf(ValidationError);
    expect(caught?.field).toBe('image');
    expect(caught?.message).toContain('sample-null-image.md');
  });

  it('sources[].url: null → ValidationError（field=sources）', () => {
    const directory = tempContentDir({
      'case/sample-null-url.md': fixtureEntryFile('case', {
        slug: 'sample-null-url',
        sources: [{ label: 'Oxford IB Biology 2023, p.311', url: null }],
      }),
    });

    const caught = loadFailure(directory);
    expect(caught).toBeInstanceOf(ValidationError);
    expect(caught?.field).toBe('sources');
    expect(caught?.message).toContain('url');
  });
});
