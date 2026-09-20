import { BODY_BLOCKS, KINDS, type Kind } from '../content-engine/types.ts';
import { FIELD_SCHEMA } from './fields.ts';

export interface ParsedForm {
  kind: Kind;
  intent: 'create' | 'update';
  fields: Record<string, unknown>;
  blocks: Record<string, string>;
  image: File | null;
  /** 用户是否勾选了「移除当前图片」：失败回填时编辑页要保留这个意图，避免复选框被重置。 */
  removeImage: boolean;
}

/**
 * parseSaveForm 的失败结果。kind / intent 非法时没有可指认的字段；只有 `field` 带 `unknownFields`。
 *
 * `image_combination`（勾选移除图片的同时又实际选了文件）发生在 kind / intent 已合法、字段已解析之后，
 * 因此额外带上 kind / intent / fields / blocks：调用方才能给出可操作的表单错误，并把用户已填内容退回。
 */
export interface ParseFailure {
  error: 'kind' | 'intent' | 'field' | 'image_combination';
  /**
   * 仅 `error === 'field'` 时出现：本次提交里**当前 kind 不允许**的键名（按提交顺序去重）。
   * 保留键名是为了让调用方能给出可操作的错误，而不是把整份提交折成一句「Bad request」。
   */
  unknownFields?: string[];
  /** 仅 `error === 'image_combination'` 时出现：已完成解析的提交内容，原样退回表单。 */
  kind?: Kind;
  intent?: 'create' | 'update';
  fields?: Record<string, unknown>;
  blocks?: Record<string, string>;
  /** 仅 `error === 'image_combination'` 时出现：该组合蕴含 removeImage=true，回填时保持勾选。 */
  removeImage?: boolean;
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

/** 与 kind 无关、任何提交都必须能带的键（CSRF 凭据与两个调度字段）。 */
const BASE_KEYS = ['_csrf', 'intent', 'kind'];

/**
 * 当前 kind 允许出现在 FormData 里的全部键。
 *
 * 辅助键（文件输入的 `xxxFile` 及其配套的 `removeImage`、复合控件的 `xxx.question` / `xxx.answer`）
 * **只在当前 kind 真的渲染了对应控件时才放行**。它们不在 FIELD_SCHEMA 的字段名里，若按「全局表单键」
 * 无条件放行，resource / help 这类没有对应控件的 kind 就能带上它们通过白名单，随后被解析循环静默丢弃、
 * 却仍然保存成功（ITEM-6 评审 S1）。允不允许必须由当前 kind 的规格算出来，而不是写死。
 */
function allowedKeys(kind: Kind): Set<string> {
  const allowed = new Set<string>(BASE_KEYS);
  for (const spec of FIELD_SCHEMA[kind]) {
    allowed.add(spec.name);
    switch (spec.control) {
      case 'file':
        allowed.add(`${spec.name}File`);
        allowed.add('removeImage');
        break;
      case 'exampleQ':
        allowed.add(`${spec.name}.question`);
        allowed.add(`${spec.name}.answer`);
        break;
    }
  }
  for (const name of BODY_BLOCKS[kind]) allowed.add(name);
  return allowed;
}

function illegalKeys(form: FormData, kind: Kind): string[] {
  const allowed = allowedKeys(kind);
  const illegal = new Set<string>();
  for (const key of form.keys()) {
    if (!allowed.has(key)) illegal.add(key);
  }
  return [...illegal];
}

export function parseSaveForm(form: FormData): ParsedForm | ParseFailure {
  const kind = text(form, 'kind');
  const intent = text(form, 'intent');
  if (!KINDS.includes(kind as Kind)) return { error: 'kind' };
  if (intent !== 'create' && intent !== 'update') return { error: 'intent' };

  const typed = kind as Kind;
  const unknownFields = illegalKeys(form, typed);
  if (unknownFields.length > 0) return { error: 'field', unknownFields };
  const removeImage = text(form, 'removeImage') !== '';
  const fields: Record<string, unknown> = {};
  let image: File | null = null;

  for (const spec of FIELD_SCHEMA[typed]) {
    // 勾选移除时 imageAlt / caption 一律不参与（删除语义）；image 的文件输入不能一起跳过：
    // 「删除 + 上传」是歧义组合，必须在解析阶段就被看见，由循环后的检查明确报错，而不是静默丢文件。
    if (removeImage && (spec.name === 'imageAlt' || spec.name === 'caption')) continue;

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
          break;
        }
        // 没选文件：勾选移除时就是不回填隐藏字段里的旧图片名（删除语义）；未勾选时保留现有图片名。
        if (!removeImage) {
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

  // I1：勾选删除的同时又实际选了文件（包括 0 字节空文件）——两种意图互相矛盾。不能像旧实现那样
  // 静默丢掉上传（用户以为换了图，实际只删了旧图），也不能把它折叠成「没选文件」（空文件会绕过
  // bad_image）。这里返回可区分的失败，由调用方转成表单错误并保留已填内容。
  if (removeImage && image !== null) {
    return { error: 'image_combination', kind: typed, intent, fields, blocks, removeImage: true };
  }

  return { kind: typed, intent, fields, blocks, image, removeImage };
}
