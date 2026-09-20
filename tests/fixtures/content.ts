import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { KINDS, type Kind } from '../../src/content-engine/types.ts';
import { defaultBody, defaultFrontmatter, entryFile, without } from '../helpers.ts';

/**
 * 协议/序列化/搜索/渲染测试的独立 fixture。
 *
 * F-06：这些测试不得读取真实 `content/` 的样例数量或固定 sample slug；真实仓库只剩
 * 不假设数量的冒烟测试（见 tests/content-engine/repository.test.ts）。
 */
export const FIXTURE_TAXONOMY = readFileSync(
  new URL('./taxonomy.json', import.meta.url),
  'utf8',
);

/** fixture 槽位：每个 kind 一条，slug 由 fixture 自己定义。 */
export const FIXTURE_SLUGS: Record<Kind, string> = {
  molecule: 'sample-fixture-molecule',
  concept: 'sample-fixture-concept',
  case: 'sample-fixture-case',
  resource: 'sample-fixture-resource',
  help: 'sample-fixture-help',
};

export const FIXTURE_CASE_SLUG = FIXTURE_SLUGS.case;

export function fixtureEntryFile(
  kind: Kind,
  overrides: Record<string, unknown> = {},
  body?: string,
): string {
  const slug = typeof overrides.slug === 'string' ? overrides.slug : FIXTURE_SLUGS[kind];
  return entryFile({ ...defaultFrontmatter(kind, slug), ...overrides }, body ?? defaultBody(kind));
}

/** 非样例（真实内容）条目：文件名不以 sample- 开头，也不带 sample 字段。 */
export function realEntryFile(
  kind: Kind,
  slug: string,
  overrides: Record<string, unknown> = {},
): string {
  return entryFile(
    { ...without(defaultFrontmatter(kind, slug), 'sample'), ...overrides },
    defaultBody(kind),
  );
}

/** taxonomy.json + 五个 kind 各一条 fixture 的 content/ 文件表。 */
export function fixtureFiles(
  overrides: Partial<Record<Kind, Record<string, unknown>>> = {},
): Record<string, string> {
  const files: Record<string, string> = { 'taxonomy.json': FIXTURE_TAXONOMY };
  for (const kind of KINDS) {
    files[`${kind}/${FIXTURE_SLUGS[kind]}.md`] = fixtureEntryFile(kind, overrides[kind] ?? {});
  }
  return files;
}

export interface FixtureWorld {
  root: string;
  contentDir: string;
  imagesRoot: string;
}

/** DEC-9 拓扑的临时世界：content/ 与 public/images/ 同级。 */
export function makeFixtureWorld(files: Record<string, string> = fixtureFiles()): FixtureWorld {
  const root = mkdtempSync(join(tmpdir(), 'biobox-fixture-'));
  const contentDir = join(root, 'content');
  const imagesRoot = join(root, 'public', 'images');
  mkdirSync(contentDir, { recursive: true });
  mkdirSync(imagesRoot, { recursive: true });
  for (const [relativePath, contents] of Object.entries(files)) {
    const fullPath = join(contentDir, relativePath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, contents, 'utf8');
  }
  return { root, contentDir, imagesRoot };
}

/** 五个 kind 目录都存在、但都没有 .md 的空内容仓库。 */
export function makeEmptyKindDirs(): string {
  const directory = mkdtempSync(join(tmpdir(), 'biobox-empty-'));
  for (const kind of KINDS) mkdirSync(join(directory, kind), { recursive: true });
  return directory;
}
