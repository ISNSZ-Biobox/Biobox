import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fail } from './errors.ts';
import {
  LEVELS,
  RESOURCE_KINDS,
  SLUG_PATTERN,
  TERM_KINDS,
  type Kind,
} from './types.ts';

export interface ReferenceBundle {
  units: Set<string>;
  moleculeTypeSubtypes: Map<string, string[]>;
  functions: Set<string>;
  conceptCategories: Set<string>;
  tags: Set<string>;
}

const KIND_DIRECTORIES: Record<Kind, string> = {
  molecule: 'molecule',
  concept: 'concept',
  case: 'case',
  resource: 'resource',
  help: 'help',
};

export function kindDirectory(kind: Kind): string {
  return KIND_DIRECTORIES[kind];
}

export function kindFromDirectory(directory: string): Kind | null {
  const found = (Object.keys(KIND_DIRECTORIES) as Kind[]).find(
    (kind) => KIND_DIRECTORIES[kind] === directory,
  );
  return found ?? null;
}

export function assertTermKind(kind: Kind): boolean {
  return TERM_KINDS.includes(kind);
}

export function readJsonFile(path: string): unknown {
  if (!existsSync(path)) return null;
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    fail('file', `无法读取：${(error as Error).message}`, path);
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    fail('file', `JSON 解析失败：${(error as Error).message}`, path);
  }
}

function emptyReferenceBundle(): ReferenceBundle {
  return {
    units: new Set(),
    moleculeTypeSubtypes: new Map(),
    functions: new Set(),
    conceptCategories: new Set(),
    tags: new Set(),
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describeValue(value: unknown): string {
  if (value === undefined) return '缺少该字段';
  return JSON.stringify(value) ?? String(value);
}

function requireSectionArray(
  taxonomy: Record<string, unknown>,
  name: string,
  path: string,
): unknown[] {
  const value = taxonomy[name];
  if (!Array.isArray(value)) {
    fail(name, `taxonomy.${name} 必须是数组（实际 ${describeValue(value)}）`, path);
  }
  return value;
}

function requireObject(
  value: unknown,
  label: string,
  field: string,
  path: string,
): Record<string, unknown> {
  if (!isPlainObject(value)) {
    fail(field, `${label} 必须是对象（实际 ${describeValue(value)}）`, path);
  }
  return value;
}

function requireNonEmptyString(
  value: unknown,
  label: string,
  field: string,
  path: string,
): string {
  if (typeof value !== 'string' || value.trim() === '') {
    fail(field, `${label} 必须是非空字符串（实际 ${describeValue(value)}）`, path);
  }
  return value;
}

function requireSlug(value: unknown, label: string, field: string, path: string): string {
  if (typeof value !== 'string' || !SLUG_PATTERN.test(value)) {
    fail(
      field,
      `${label} 必须是合法 slug（小写字母/数字，单个连字符分隔）（实际 ${describeValue(value)}）`,
      path,
    );
  }
  return value;
}

function requireNonNegativeInteger(
  value: unknown,
  label: string,
  field: string,
  path: string,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    fail(field, `${label} 必须是 ≥0 的整数（实际 ${describeValue(value)}）`, path);
  }
  return value;
}

function parseUnits(taxonomy: Record<string, unknown>, path: string): Set<string> {
  const raw = requireSectionArray(taxonomy, 'units', path);
  const slugs = new Map<string, number>();
  raw.forEach((item, index) => {
    const unit = requireObject(item, `taxonomy.units[${index}]`, 'units', path);
    const slug = requireSlug(unit.slug, `taxonomy.units[${index}].slug`, 'units', path);
    requireNonEmptyString(unit.title, `taxonomy.units[${index}].title`, 'units', path);
    // order 只保留「≥0 整数」结构校验：DEC-3 未要求全局唯一，现有消费者
    // （reference.units 是 Set；filters.ts / units.astro 只按 slug 使用）不依赖唯一性。
    requireNonNegativeInteger(
      unit.order,
      `taxonomy.units[${index}].order`,
      'units',
      path,
    );
    requireNonEmptyString(unit.overview, `taxonomy.units[${index}].overview`, 'units', path);

    const slugAt = slugs.get(slug);
    if (slugAt !== undefined) {
      fail(
        'units',
        `taxonomy.units[${index}].slug "${slug}" 重复（与 taxonomy.units[${slugAt}] 相同）`,
        path,
      );
    }
    slugs.set(slug, index);
  });

  return new Set(slugs.keys());
}

function parseMoleculeTypes(
  taxonomy: Record<string, unknown>,
  path: string,
): Map<string, string[]> {
  const raw = requireSectionArray(taxonomy, 'moleculeTypes', path);
  const result = new Map<string, string[]>();
  const keys = new Map<string, number>();

  raw.forEach((entry, index) => {
    const item = requireObject(entry, `taxonomy.moleculeTypes[${index}]`, 'moleculeTypes', path);
    const key = requireSlug(item.key, `taxonomy.moleculeTypes[${index}].key`, 'moleculeTypes', path);

    const keyAt = keys.get(key);
    if (keyAt !== undefined) {
      fail(
        'moleculeTypes',
        `taxonomy.moleculeTypes[${index}].key "${key}" 重复（与 taxonomy.moleculeTypes[${keyAt}] 相同）`,
        path,
      );
    }
    keys.set(key, index);

    const subtypesRaw = item.subtypes;
    if (!Array.isArray(subtypesRaw)) {
      fail(
        'moleculeTypes',
        `taxonomy.moleculeTypes[${index}].subtypes 必须是数组（实际 ${describeValue(subtypesRaw)}）`,
        path,
      );
    }

    const subtypes: string[] = [];
    const subtypeAt = new Map<string, number>();
    subtypesRaw.forEach((subtype, subIndex) => {
      const value = requireSlug(
        subtype,
        `taxonomy.moleculeTypes[${index}].subtypes[${subIndex}]`,
        'moleculeTypes',
        path,
      );
      const first = subtypeAt.get(value);
      if (first !== undefined) {
        fail(
          'moleculeTypes',
          `taxonomy.moleculeTypes[${index}].subtypes[${subIndex}] "${value}" 重复（与同 type 的 subtypes[${first}] 相同）`,
          path,
        );
      }
      subtypeAt.set(value, subIndex);
      subtypes.push(value);
    });

    result.set(key, subtypes);
  });

  return result;
}

/** DEC-3：functions / conceptCategories / tags 的元素按 kebab-case 校验；
 *  levels / resourceKinds 是固定常量集合（allowed），内容值不套 slug 格式。 */
function parseStringSet(
  taxonomy: Record<string, unknown>,
  name: string,
  path: string,
  options: { allowed?: readonly string[]; slug?: boolean } = {},
): Set<string> {
  const raw = requireSectionArray(taxonomy, name, path);
  const seen = new Map<string, number>();
  const allowed = options.allowed;

  raw.forEach((item, index) => {
    const label = `taxonomy.${name}[${index}]`;
    const value = options.slug
      ? requireSlug(item, label, name, path)
      : requireNonEmptyString(item, label, name, path);
    if (allowed !== undefined && !allowed.includes(value)) {
      fail(name, `${label} "${value}" 不是允许值（只允许 ${allowed.join(' / ')}）`, path);
    }
    const first = seen.get(value);
    if (first !== undefined) {
      fail(
        name,
        `taxonomy.${name}[${index}] "${value}" 重复（与 taxonomy.${name}[${first}] 相同）`,
        path,
      );
    }
    seen.set(value, index);
  });

  return new Set(seen.keys());
}

export function loadTaxonomy(contentDir: string): ReferenceBundle {
  const path = join(contentDir, 'taxonomy.json');

  // 缺失 taxonomy.json 与“文件存在但内容坏掉”是两种状态（F-08）：
  // 缺失 = 尚无分类表（空站点/新仓库仍可启动，沿用空 ReferenceBundle + 关闭值域校验）；
  // 存在但为字面 null 或坏结构 = 坏配置，必须 fail closed（DEC-3 / DEC-12）。
  if (!existsSync(path)) return emptyReferenceBundle();

  const raw = readJsonFile(path);

  if (raw === null) {
    fail(
      'file',
      'taxonomy.json 存在但内容是字面 null（坏配置）。请删掉该文件或写入 DEC-3 定义的对象；不得用 null 表示空分类表',
      path,
    );
  }

  if (typeof raw !== 'object' || Array.isArray(raw)) {
    fail(
      'file',
      `taxonomy.json 必须是一个对象（实际 ${Array.isArray(raw) ? '数组' : typeof raw}）`,
      path,
    );
  }

  const taxonomy = raw as Record<string, unknown>;
  const units = parseUnits(taxonomy, path);
  const moleculeTypeSubtypes = parseMoleculeTypes(taxonomy, path);
  const functions = parseStringSet(taxonomy, 'functions', path, { slug: true });
  const conceptCategories = parseStringSet(taxonomy, 'conceptCategories', path, { slug: true });
  const tags = parseStringSet(taxonomy, 'tags', path, { slug: true });
  parseStringSet(taxonomy, 'levels', path, { allowed: LEVELS });
  parseStringSet(taxonomy, 'resourceKinds', path, { allowed: RESOURCE_KINDS });
  requireSectionArray(taxonomy, 'classes', path);

  return { units, moleculeTypeSubtypes, functions, conceptCategories, tags };
}

export function isReferenceEmpty(reference: ReferenceBundle): boolean {
  return (
    reference.units.size === 0 &&
    reference.moleculeTypeSubtypes.size === 0 &&
    reference.functions.size === 0 &&
    reference.conceptCategories.size === 0 &&
    reference.tags.size === 0
  );
}
