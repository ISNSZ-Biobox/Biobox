import { readdirSync, readFileSync, existsSync, statSync, type Stats } from 'node:fs';
import { join, relative } from 'node:path';
import { fail } from './errors.ts';
import { splitEntryFile } from './frontmatter.ts';
import { validateEntry, type RawEntry } from './entry.ts';
import {
  kindDirectory,
  kindFromDirectory,
  loadTaxonomy,
  type ReferenceBundle,
} from './reference.ts';
import { IMAGE_MAX_BYTES, KINDS, SAMPLE_MAX_COUNT, type Entry, type Kind } from './types.ts';

export interface ContentRepository {
  root: string;
  reference: ReferenceBundle;
  entries: Entry[];
  bySlug: Map<string, Entry>;
  samples: Entry[];
}

function listEntryFiles(root: string, kind: Kind): string[] {
  const directory = join(root, kindDirectory(kind));
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => join(directory, name));
}

// ITEM-1 change review 2.2：引用的图片必须真实存在、是普通文件且大小在 (0, 1MB]；
// 读取路径与写回路径一样 fail loud，校验失败让整个 load 抛错，不跳过该条。
function assertImageUsable(entry: Entry, imagesRoot: string): void {
  if (entry.image === null) return;
  const imagePath = join(imagesRoot, entry.image);
  let stats: Stats;
  try {
    // 单次 statSync：existsSync + statSync 之间存在 TOCTOU；stat 的原始错误也必须
    // 收敛成 ValidationError，不能逃逸成框架级 500。
    stats = statSync(imagePath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      fail('image', `引用的图片不存在：${entry.image}（查找路径 ${imagePath}）`, entry.path);
    }
    fail('image', `引用的图片无法读取（${code ?? '未知错误'}）：${entry.image}（${imagePath}）`, entry.path);
  }
  if (!stats.isFile()) {
    fail('image', `引用的图片不是普通文件：${entry.image}（${imagePath}）`, entry.path);
  }
  if (stats.size === 0) {
    fail('image', `引用的图片为空文件（0 字节）：${entry.image}（${imagePath}）`, entry.path);
  }
  if (stats.size > IMAGE_MAX_BYTES) {
    fail(
      'image',
      `引用的图片超过 ${IMAGE_MAX_BYTES / 1024 / 1024}MB：${entry.image} 实际 ${stats.size} 字节（上限 ${IMAGE_MAX_BYTES} 字节）`,
      entry.path,
    );
  }
}

export function loadRepository(
  contentDir: string,
  options: { imagesRoot?: string } = {},
): ContentRepository {
  // DEC-9 拓扑：content/ 与 public/images/ 同级，默认解析到 contentDir 的兄弟目录。
  const imagesRoot = options.imagesRoot ?? join(contentDir, '..', 'public', 'images');
  const reference = loadTaxonomy(contentDir);
  const entries: Entry[] = [];

  for (const kind of KINDS) {
    for (const file of listEntryFiles(contentDir, kind)) {
      const directory = kindDirectory(kind);
      const directoryKind = kindFromDirectory(directory);
      if (directoryKind === null) fail('kind', `未知的内容目录 ${directory}`, file);

      const raw = readFileSync(file, 'utf8');
      const displayPath = relative(process.cwd(), file);
      const { frontmatter, body } = splitEntryFile(raw, displayPath);
      const rawEntry: RawEntry = {
        path: displayPath,
        directoryKind,
        fileName: file.slice(file.lastIndexOf('/') + 1),
        frontmatter,
        body,
      };
      const entry = validateEntry(rawEntry, reference);
      assertImageUsable(entry, imagesRoot);
      entries.push(entry);
    }
  }

  const bySlug = new Map<string, Entry>();
  for (const entry of entries) {
    const existing = bySlug.get(entry.slug);
    if (existing !== undefined) {
      fail(
        'slug',
        `slug "${entry.slug}" 重复：${existing.path} 与 ${entry.path}（slug 必须跨类型全局唯一）`,
        entry.path,
      );
    }
    bySlug.set(entry.slug, entry);
  }

  const helpOrders = new Map<number, string>();
  for (const entry of entries) {
    if (entry.kind !== 'help' || entry.order === null) continue;
    const existing = helpOrders.get(entry.order);
    if (existing !== undefined) {
      fail('order', `order ${entry.order} 重复：${existing} 与 ${entry.path}`, entry.path);
    }
    helpOrders.set(entry.order, entry.path);
  }

  const samples = entries.filter((entry) => entry.sample);
  if (samples.length > SAMPLE_MAX_COUNT) {
    fail('sample', `样例文件不得超过 ${SAMPLE_MAX_COUNT} 份，实际 ${samples.length} 份`, contentDir);
  }

  return { root: contentDir, reference, entries, bySlug, samples };
}
