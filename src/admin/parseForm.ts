import { BODY_BLOCKS, KINDS, type Kind } from '../content-engine/types.ts';
import { FIELD_SCHEMA } from './fields.ts';

export interface ParsedForm {
  kind: Kind;
  intent: 'create' | 'update';
  fields: Record<string, unknown>;
  blocks: Record<string, string>;
  image: File | null;
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function optionalText(form: FormData, name: string): string | null {
  const value = text(form, name);
  return value === '' ? null : value;
}

function parseSources(raw: string): { label: string; url?: string }[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line) => {
      const separator = line.indexOf('|');
      if (separator === -1) return { label: line };

      const label = line.slice(0, separator).trim();
      const url = line.slice(separator + 1).trim();
      return url === '' ? { label } : { label, url };
    });
}

const FORM_KEYS = ['_csrf', 'intent', 'kind', 'removeImage', 'imageFile'];
const EXAMPLE_KEYS = ['exampleQ.question', 'exampleQ.answer'];

function permits(form: FormData, kind: Kind): boolean {
  const allowed = new Set<string>([
    ...FORM_KEYS,
    ...EXAMPLE_KEYS,
    ...FIELD_SCHEMA[kind].map((spec) => spec.name),
    ...BODY_BLOCKS[kind],
  ]);
  for (const key of form.keys()) {
    if (!allowed.has(key)) return false;
  }
  return true;
}

export function parseSaveForm(form: FormData): ParsedForm | { error: string } {
  const kind = text(form, 'kind');
  const intent = text(form, 'intent');
  if (!KINDS.includes(kind as Kind)) return { error: 'kind' };
  if (intent !== 'create' && intent !== 'update') return { error: 'intent' };

  const typed = kind as Kind;
  if (!permits(form, typed)) return { error: 'field' };
  const removeImage = text(form, 'removeImage') !== '';
  const fields: Record<string, unknown> = {};
  let image: File | null = null;

  for (const spec of FIELD_SCHEMA[typed]) {
    if (removeImage && (spec.name === 'image' || spec.name === 'imageAlt' || spec.name === 'caption')) {
      continue;
    }

    switch (spec.control) {
      case 'hidden': {
        fields[spec.name] = typed;
        break;
      }
      case 'text':
      case 'readonly':
      case 'select':
      case 'radio': {
        const value = optionalText(form, spec.name);
        if (value !== null) fields[spec.name] = value;
        break;
      }
      case 'number': {
        const value = optionalText(form, spec.name);
        if (value !== null) fields[spec.name] = Number(value);
        break;
      }
      case 'checkboxGroup': {
        const values = form
          .getAll(spec.name)
          .filter((item): item is string => typeof item === 'string' && item !== '');
        if (values.length > 0) fields[spec.name] = values;
        break;
      }
      case 'sources': {
        const sources = parseSources(text(form, spec.name));
        if (sources.length > 0) fields.sources = sources;
        break;
      }
      case 'exampleQ': {
        const question = text(form, 'exampleQ.question');
        const answer = text(form, 'exampleQ.answer');
        if (question !== '' || answer !== '') fields.exampleQ = { question, answer };
        break;
      }
      case 'file': {
        const upload = form.get(`${spec.name}File`);
        // 只判断「用户选没选文件」。文件是否合法（扩展名、大小、是否为空）一律交给 writeback 的
        // 图片校验去判——这里若顺手用 size 预筛，会把「选了空文件」（非法）误当成「没选文件」，
        // 于是下游整条校验链都够不着，变成一个既不报错也不改图的静默保存。
        if (upload !== null && typeof upload !== 'string' && upload.name !== '') {
          image = upload;
        } else {
          const existing = optionalText(form, spec.name);
          if (existing !== null) fields[spec.name] = existing;
        }
        break;
      }
      case 'textarea':
        break;
    }
  }

  const blocks: Record<string, string> = {};
  for (const name of BODY_BLOCKS[typed]) blocks[name] = text(form, name);

  return { kind: typed, intent, fields, blocks, image };
}
