import { join } from 'node:path';
import { SAMPLE_MAX_COUNT, type Kind } from '../content-engine/types.ts';
import { FIELD_SCHEMA } from './fields.ts';
import { parseSaveForm } from './parseForm.ts';
import { PUSH_STATE_UNKNOWN_CODE, ROLLBACK_FAILED_CODE, saveEntry } from '../server/writeback.ts';

export interface SaveFailure {
  errors: Record<string, string>;
  values: Record<string, unknown>;
  blocks: Record<string, string>;
  currentImage: string | null;
  /**
   * I1 后续：用户在本次提交里勾选了「移除当前图片」。失败经 PRG + flash 回填编辑页时，
   * 复选框必须保持勾选——否则用户改完必填字段再提交，移除意图被静默丢掉，图片被保留。
   * 成功路径不读它（正常编辑行为不变）。
   */
  removeImage?: boolean;
}

export type SubmitResult =
  | { kind: 'saved'; redirect: string }
  | { kind: 'rejected'; redirectTo: string; failure: SaveFailure }
  | { kind: 'unreadable' };

const REASONS: Record<string, string> = {
  slug_taken: 'That slug is already used by another entry. Nothing was saved.',
  entry_not_found: 'That entry no longer exists. Nothing was saved.',
  push_conflict:
    'Someone else changed this file on the server first. Nothing was saved. Reload and try again.',
  // F-17：回滚失败后本地与远端 Git 状态未知：编辑员不能重复提交，必须先让人检查仓库状态。
  [ROLLBACK_FAILED_CODE]:
    'The save failed and the automatic rollback also failed, so the local and remote Git state is unknown. Do not submit this form again. Ask an administrator to check the repository Git state before retrying.',
  // 阶段 1B：push 结果无法确认（远端可能已接受本次提交）时不 rollback，本地提交保留。
  // 编辑员不能重复提交，必须先由管理员核对仓库 Git 状态；失败分支照常退回 values / blocks。
  [PUSH_STATE_UNKNOWN_CODE]:
    'The save may have already reached the server, so the remote Git state is unknown. Do not submit this form again. Ask an administrator to check the repository Git state before retrying.',
  image_too_large: 'The image is larger than 1 MB.',
  bad_image: 'Images must be png, jpg, jpeg, webp or gif, lowercase only, with one extension, and not empty.',
  // F-09：新建样例超过读取侧上限时写入前拒绝；文案要说明没有写入，以及如何腾出名额。
  sample_limit: `This repository already has the maximum of ${SAMPLE_MAX_COUNT} sample entries, so nothing was saved. Remove or rename an existing sample entry (content/*/sample-*.md), or use a slug that does not start with sample-, then try again.`,
};

// I1：HTML 表单里「勾选移除旧图」与「选中新文件」同时提交的解析失败文案。挂在该字段上，
// 用户能在图片控件旁看到原因；values / blocks 会在 submitSave 里原样退回。
const IMAGE_COMBINATION_ERROR =
  'Choose either to remove the current image or to upload a replacement — not both. Nothing was saved.';

function labelOf(kind: Kind, field: string): string {
  return FIELD_SCHEMA[kind].find((item) => item.name === field)?.label ?? field;
}

function isMissing(kind: Kind, fields: Record<string, unknown>, field: string): boolean {
  const spec = FIELD_SCHEMA[kind].find((item) => item.name === field);
  if (spec === undefined || !spec.required) return false;
  const value = fields[field];
  return value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
}

export async function submitSave(
  form: FormData,
  actor: string,
  currentImage: string | null,
): Promise<SubmitResult> {
  const parsed = parseSaveForm(form);
  if ('error' in parsed) {
    // I1：删除与上传同时提交是可区分的解析失败，不是「表单不可读」。转成可操作的表单错误，
    // 并把已解析出的 values / blocks 原样退回，用户不用重填。
    if (
      parsed.error === 'image_combination' &&
      parsed.kind !== undefined &&
      parsed.intent !== undefined
    ) {
      const slug = typeof parsed.fields?.slug === 'string' ? parsed.fields.slug : '';
      return {
        kind: 'rejected',
        redirectTo:
          parsed.intent === 'create'
            ? `/admin/new/${parsed.kind}`
            : `/admin/edit/${parsed.kind}/${slug}`,
        failure: {
          errors: { image: IMAGE_COMBINATION_ERROR },
          values: parsed.fields ?? {},
          blocks: parsed.blocks ?? {},
          currentImage,
          removeImage: parsed.removeImage === true,
        },
      };
    }
    return { kind: 'unreadable' };
  }

  const slug = typeof parsed.fields.slug === 'string' ? parsed.fields.slug : '';
  const redirectTo =
    parsed.intent === 'create'
      ? `/admin/new/${parsed.kind}`
      : `/admin/edit/${parsed.kind}/${slug}`;

  const failure = (errors: Record<string, string>): SubmitResult => ({
    kind: 'rejected',
    redirectTo,
    failure: {
      errors,
      values: parsed.fields,
      blocks: parsed.blocks,
      currentImage,
      removeImage: parsed.removeImage,
    },
  });

  const image =
    parsed.image === null
      ? null
      : { fileName: parsed.image.name, bytes: new Uint8Array(await parsed.image.arrayBuffer()) };

  const root = process.cwd();
  const outcome = await saveEntry(
    {
      kind: parsed.kind,
      intent: parsed.intent,
      fields: parsed.fields,
      blocks: parsed.blocks,
      image,
    },
    actor,
    { repoRoot: root, contentRoot: join(root, 'content'), imagesRoot: join(root, 'public', 'images') },
  );

  if (outcome.ok) {
    return { kind: 'saved', redirect: `/admin/edit/${parsed.kind}/${outcome.slug}` };
  }

  const reason = REASONS[outcome.code];
  if (reason !== undefined) return failure({ [outcome.field ?? 'form']: reason });

  const field = outcome.field ?? '';
  if (field === '') return failure({ form: 'This entry could not be saved. Nothing was written.' });
  if (isMissing(parsed.kind, parsed.fields, field)) {
    return failure({ [field]: `${labelOf(parsed.kind, field)} is required.` });
  }
  return failure({ [field]: `${labelOf(parsed.kind, field)} could not be accepted.` });
}
