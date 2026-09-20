import { fail } from './errors.ts';
import { parseBodyBlocks } from './frontmatter.ts';
import {
  ALLOWED_FIELDS,
  DATE_PATTERN,
  IMAGE_EXTENSIONS,
  LEVELS,
  RESOURCE_KINDS,
  SAMPLE_SLUG_PREFIX,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  SOURCE_LABEL_MAX_LENGTH,
  TERM_KINDS,
  TITLE_MAX_LENGTH,
  WHY_MAX_LENGTH,
  type Entry,
  type ExampleQ,
  type Kind,
  type Level,
  type ResourceKind,
  type Source,
} from './types.ts';
import { isReferenceEmpty, type ReferenceBundle } from './reference.ts';

export interface RawEntry {
  path: string;
  directoryKind: Kind;
  fileName: string;
  frontmatter: Record<string, unknown>;
  body: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(
  frontmatter: Record<string, unknown>,
  field: string,
  source: string,
  maxLength?: number,
): string {
  const value = frontmatter[field];
  if (typeof value !== 'string' || value.trim() === '') {
    fail(field, `字段 ${field} 必须是非空字符串`, source);
  }
  if (maxLength !== undefined && value.length > maxLength) {
    fail(field, `字段 ${field} 长度不得超过 ${maxLength}，实际 ${value.length}`, source);
  }
  return value;
}

function requireStringArray(
  frontmatter: Record<string, unknown>,
  field: string,
  source: string,
): string[] {
  const value = frontmatter[field];
  if (!Array.isArray(value) || value.length === 0) {
    fail(field, `字段 ${field} 必须是非空数组`, source);
  }
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || item.trim() === '') {
      fail(field, `字段 ${field} 的元素必须是非空字符串`, source);
    }
    result.push(item);
  }
  return result;
}

function optionalString(
  frontmatter: Record<string, unknown>,
  field: string,
  source: string,
): string | null {
  const value = frontmatter[field];
  // B1：只有字段缺席（undefined）才是「未提供」。显式 null（YAML 里写 `image:` 或 `image: null`）
  // 是写坏了的值，必须 fail loud，不能被当成缺省值静默放过。
  if (value === undefined) return null;
  if (typeof value !== 'string' || value.trim() === '') {
    fail(field, `字段 ${field} 若出现必须是非空字符串`, source);
  }
  return value;
}

function assertAllowedFields(
  frontmatter: Record<string, unknown>,
  kind: Kind,
  source: string,
): void {
  const allowed = new Set(ALLOWED_FIELDS[kind]);
  for (const key of Object.keys(frontmatter)) {
    if (!allowed.has(key)) {
      fail(
        key,
        `字段 ${key} 不属于类型 ${kind} 的允许集合（允许：${[...allowed].join(', ')}）`,
        source,
      );
    }
  }
}

function assertInTable(
  value: string,
  table: Set<string>,
  field: string,
  source: string,
): void {
  if (table.size === 0) return;
  if (!table.has(value)) {
    fail(field, `字段 ${field} 的值 "${value}" 不在分类表 taxonomy 中`, source);
  }
}

function assertEveryInTable(
  values: string[],
  table: Set<string>,
  field: string,
  source: string,
): void {
  for (const value of values) assertInTable(value, table, field, source);
}

function parseSources(value: unknown, source: string): Source[] {
  if (!Array.isArray(value) || value.length === 0) {
    fail('sources', '字段 sources 必须是非空数组', source);
  }
  const result: Source[] = [];
  for (const [index, item] of value.entries()) {
    if (!isPlainObject(item)) {
      fail('sources', `sources[${index}] 必须是对象 { label, url? }`, source);
    }
    const label = item.label;
    if (typeof label !== 'string' || label.trim() === '') {
      fail('sources', `sources[${index}].label 必须是非空字符串`, source);
    }
    if (label.length > SOURCE_LABEL_MAX_LENGTH) {
      fail('sources', `sources[${index}].label 长度不得超过 ${SOURCE_LABEL_MAX_LENGTH}`, source);
    }
    const extra = Object.keys(item).filter((key) => key !== 'label' && key !== 'url');
    if (extra.length > 0) {
      fail('sources', `sources[${index}] 含未允许的字段：${extra.join(', ')}`, source);
    }
    const url = item.url;
    // B1：url 缺失（undefined）才省略；显式 null 是坏值，必须 fail loud，不能静默当缺失。
    if (url === undefined) {
      result.push({ label });
      continue;
    }
    if (typeof url !== 'string' || !/^https?:\/\/\S+$/.test(url)) {
      fail('sources', `sources[${index}].url 必须是 http/https 链接`, source);
    }
    result.push({ label, url });
  }
  return result;
}

function parseExampleQ(value: unknown, source: string): ExampleQ {
  if (!isPlainObject(value)) {
    fail('exampleQ', '字段 exampleQ 必须是对象 { question, answer }', source);
  }
  const extra = Object.keys(value).filter((key) => key !== 'question' && key !== 'answer');
  if (extra.length > 0) {
    fail('exampleQ', `exampleQ 含未允许的字段：${extra.join(', ')}`, source);
  }
  const question = value.question;
  const answer = value.answer;
  if (typeof question !== 'string' || question.trim() === '') {
    fail('exampleQ', 'exampleQ.question 必须是非空字符串', source);
  }
  if (typeof answer !== 'string' || answer.trim() === '') {
    fail('exampleQ', 'exampleQ.answer 必须是非空字符串', source);
  }
  return { question, answer };
}

function assertSampleFlag(
  frontmatter: Record<string, unknown>,
  fileName: string,
  source: string,
): boolean {
  const looksLikeSample = fileName.startsWith(SAMPLE_SLUG_PREFIX);
  const flag = frontmatter.sample;

  if (flag !== undefined && flag !== true) {
    fail('sample', '字段 sample 只允许取值 true（样例文件才可带该字段）', source);
  }
  const hasFlag = flag === true;

  if (looksLikeSample && !hasFlag) {
    fail(
      'sample',
      `文件名以 ${SAMPLE_SLUG_PREFIX} 开头，必须同时带 frontmatter 字段 sample: true`,
      source,
    );
  }
  if (!looksLikeSample && hasFlag) {
    fail(
      'sample',
      `非样例文件（文件名不以 ${SAMPLE_SLUG_PREFIX} 开头）不得带 sample: true`,
      source,
    );
  }
  return hasFlag;
}

function firstSentence(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  const match = /^.*?[.!?](?=\s|$)/.exec(trimmed);
  return match === null ? trimmed : match[0];
}

export function validateEntry(raw: RawEntry, reference: ReferenceBundle): Entry {
  const { frontmatter, body, path, fileName, directoryKind } = raw;
  const strictTable = !isReferenceEmpty(reference);

  assertAllowedFields(frontmatter, directoryKind, path);

  const kind = requireString(frontmatter, 'kind', path);
  if (kind !== directoryKind) {
    fail('kind', `kind 声明为 "${kind}"，但文件位于 ${directoryKind} 目录`, path);
  }

  const slug = requireString(frontmatter, 'slug', path);
  if (!SLUG_PATTERN.test(slug)) {
    fail('slug', `slug "${slug}" 不合法（只允许小写字母、数字、单个连字符分隔）`, path);
  }
  if (slug.length > SLUG_MAX_LENGTH) {
    fail('slug', `slug 长度不得超过 ${SLUG_MAX_LENGTH}`, path);
  }
  if (fileName !== `${slug}.md`) {
    fail('slug', `文件名必须是 ${slug}.md，实际为 ${fileName}`, path);
  }

  const title = requireString(frontmatter, 'title', path, TITLE_MAX_LENGTH);
  const author = requireString(frontmatter, 'author', path);

  const updatedAt = requireString(frontmatter, 'updatedAt', path);
  if (!DATE_PATTERN.test(updatedAt)) {
    fail('updatedAt', 'updatedAt 必须是 YYYY-MM-DD 格式', path);
  }

  const sample = assertSampleFlag(frontmatter, fileName, path);
  const blocks = parseBodyBlocks(body, directoryKind, path);

  const isTerm = TERM_KINDS.includes(directoryKind);

  let units: string[] = [];
  let level: Level | null = null;
  let tags: string[] = [];
  let sources: Source[] = [];
  let exampleQ: ExampleQ | null = null;
  let image: string | null = null;
  let imageAlt: string | null = null;
  let caption: string | null = null;
  let type: string | null = null;
  let subtype: string | null = null;
  let functions: string[] = [];
  let category: string | null = null;
  let resourceKind: ResourceKind | null = null;
  let url: string | null = null;
  let why: string | null = null;
  let order: number | null = null;

  if (isTerm) {
    units = requireStringArray(frontmatter, 'units', path);
    if (strictTable) assertEveryInTable(units, reference.units, 'units', path);

    const levelValue = requireString(frontmatter, 'level', path);
    if (!(LEVELS as readonly string[]).includes(levelValue)) {
      fail('level', `level 必须是 ${LEVELS.join(' / ')} 之一，实际为 "${levelValue}"`, path);
    }
    level = levelValue as Level;

    tags = requireStringArray(frontmatter, 'tags', path);
    if (strictTable) assertEveryInTable(tags, reference.tags, 'tags', path);

    sources = parseSources(frontmatter.sources, path);
    exampleQ = parseExampleQ(frontmatter.exampleQ, path);

    image = optionalString(frontmatter, 'image', path);
    imageAlt = optionalString(frontmatter, 'imageAlt', path);
    caption = optionalString(frontmatter, 'caption', path);

    if (image !== null) {
      const match = /^([a-z0-9-]+)\.([a-z0-9]+)$/.exec(image);
      if (match === null) {
        fail('image', `image 必须是 {slug}.{ext} 形式，实际为 "${image}"`, path);
      }
      const [, imageSlug, extension] = match;
      if (imageSlug !== slug) {
        fail('image', `image 文件名必须与 slug 一致（${slug}.{ext}），实际为 "${image}"`, path);
      }
      if (!(IMAGE_EXTENSIONS as readonly string[]).includes(extension ?? '')) {
        fail(
          'image',
          `image 扩展名只允许 ${IMAGE_EXTENSIONS.join(' / ')}（小写），实际为 ".${extension}"`,
          path,
        );
      }
      if (imageAlt === null) {
        fail('imageAlt', '有 image 时必须提供 imageAlt', path);
      }
    } else {
      if (imageAlt !== null) fail('imageAlt', '没有 image 时不得出现 imageAlt', path);
      if (caption !== null) fail('caption', '没有 image 时不得出现 caption', path);
    }
  }

  if (directoryKind === 'molecule') {
    type = requireString(frontmatter, 'type', path);
    functions = requireStringArray(frontmatter, 'functions', path);
    if (strictTable) {
      assertInTable(type, new Set(reference.moleculeTypeSubtypes.keys()), 'type', path);
      assertEveryInTable(functions, reference.functions, 'functions', path);
    }
    subtype = optionalString(frontmatter, 'subtype', path);
    const knownSubtypes = strictTable ? reference.moleculeTypeSubtypes.get(type) : undefined;
    if (knownSubtypes !== undefined) {
      if (knownSubtypes.length > 0) {
        if (subtype === null) {
          fail('subtype', `类型 ${type} 有细分值，subtype 为必填`, path);
        }
        if (!knownSubtypes.includes(subtype)) {
          fail('subtype', `subtype "${subtype}" 不属于类型 ${type} 的细分值`, path);
        }
      } else if (subtype !== null) {
        fail('subtype', `类型 ${type} 没有细分值，subtype 必须不出现`, path);
      }
    }
  }

  if (directoryKind === 'concept') {
    category = requireString(frontmatter, 'category', path);
    if (strictTable) assertInTable(category, reference.conceptCategories, 'category', path);
  }

  if (directoryKind === 'resource') {
    const resourceKindValue = requireString(frontmatter, 'resourceKind', path);
    if (!(RESOURCE_KINDS as readonly string[]).includes(resourceKindValue)) {
      fail(
        'resourceKind',
        `resourceKind 必须是 ${RESOURCE_KINDS.join(' / ')} 之一`,
        path,
      );
    }
    resourceKind = resourceKindValue as ResourceKind;
    url = requireString(frontmatter, 'url', path);
    if (!/^https?:\/\/\S+$/.test(url)) {
      fail('url', 'url 必须是 http/https 链接', path);
    }
    why = requireString(frontmatter, 'why', path, WHY_MAX_LENGTH);
  }

  if (directoryKind === 'help') {
    const orderValue = frontmatter.order;
    if (typeof orderValue !== 'number' || !Number.isInteger(orderValue) || orderValue < 0) {
      fail('order', 'order 必须是 ≥0 的整数', path);
    }
    order = orderValue;
  }

  const definition =
    directoryKind === 'resource'
      ? (why ?? '')
      : directoryKind === 'help'
        ? firstSentence(blocks.Answer ?? '')
        : firstSentence(blocks.Definition ?? '');

  return {
    path,
    kind: directoryKind,
    slug,
    title,
    author,
    updatedAt,
    sample,
    units,
    level,
    tags,
    sources,
    exampleQ,
    image,
    imageAlt,
    caption,
    type,
    subtype,
    functions,
    category,
    resourceKind,
    url,
    why,
    order,
    blocks,
    definition,
  };
}
