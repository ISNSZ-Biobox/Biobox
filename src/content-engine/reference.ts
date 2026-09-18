import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fail } from './errors.ts';
import { TERM_KINDS, type Kind } from './types.ts';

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

export function loadTaxonomy(contentDir: string): ReferenceBundle {
  const path = join(contentDir, 'taxonomy.json');
  const raw = readJsonFile(path);

  if (raw === null) {
    return {
      units: new Set(),
      moleculeTypeSubtypes: new Map(),
      functions: new Set(),
      conceptCategories: new Set(),
      tags: new Set(),
    };
  }

  if (typeof raw !== 'object' || Array.isArray(raw)) {
    fail('file', 'taxonomy.json 必须是一个对象', path);
  }

  const record = raw as Record<string, unknown>;
  const units = new Set<string>();
  const moleculeTypeSubtypes = new Map<string, string[]>();
  const functions = new Set<string>();
  const conceptCategories = new Set<string>();
  const tags = new Set<string>();

  const unitsRaw = record.units;
  if (!Array.isArray(unitsRaw)) fail('units', 'taxonomy.units 必须是数组', path);
  for (const [index, unit] of unitsRaw.entries()) {
    if (typeof unit !== 'object' || unit === null || Array.isArray(unit)) {
      fail('units', `taxonomy.units[${index}] 必须是对象`, path);
    }
    const slug = (unit as Record<string, unknown>).slug;
    if (typeof slug !== 'string' || slug === '') {
      fail('units', `taxonomy.units[${index}].slug 必须是非空字符串`, path);
    }
    units.add(slug);
  }

  const typesRaw = record.moleculeTypes;
  if (!Array.isArray(typesRaw)) fail('moleculeTypes', 'taxonomy.moleculeTypes 必须是数组', path);
  for (const [index, entry] of typesRaw.entries()) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      fail('moleculeTypes', `taxonomy.moleculeTypes[${index}] 必须是对象`, path);
    }
    const item = entry as Record<string, unknown>;
    const key = item.key;
    if (typeof key !== 'string' || key === '') {
      fail('moleculeTypes', `taxonomy.moleculeTypes[${index}].key 必须是非空字符串`, path);
    }
    const subtypesRaw = item.subtypes;
    if (!Array.isArray(subtypesRaw)) {
      fail('moleculeTypes', `taxonomy.moleculeTypes[${index}].subtypes 必须是数组`, path);
    }
    const subtypes: string[] = [];
    for (const subtype of subtypesRaw) {
      if (typeof subtype !== 'string' || subtype === '') {
        fail('moleculeTypes', `taxonomy.moleculeTypes[${index}].subtypes 元素必须是非空字符串`, path);
      }
      subtypes.push(subtype);
    }
    moleculeTypeSubtypes.set(key, subtypes);
  }

  const collect = (name: string, target: Set<string>): void => {
    const value = record[name];
    if (!Array.isArray(value)) fail(name, `taxonomy.${name} 必须是数组`, path);
    for (const item of value) {
      if (typeof item !== 'string' || item === '') {
        fail(name, `taxonomy.${name} 元素必须是非空字符串`, path);
      }
      target.add(item);
    }
  };

  collect('functions', functions);
  collect('conceptCategories', conceptCategories);
  collect('tags', tags);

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
