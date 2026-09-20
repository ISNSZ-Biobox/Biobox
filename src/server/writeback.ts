import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, type Dirent } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { validateEntry, type RawEntry } from '../content-engine/entry.ts';
import { ValidationError } from '../content-engine/errors.ts';
import { splitEntryFile } from '../content-engine/frontmatter.ts';
import { kindDirectory, loadTaxonomy } from '../content-engine/reference.ts';
import { renderBody, serializeEntry } from '../content-engine/serialize.ts';
import {
  IMAGE_EXTENSIONS,
  IMAGE_MAX_BYTES,
  KINDS,
  SAMPLE_MAX_COUNT,
  SAMPLE_SLUG_PREFIX,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  type Entry,
  type Kind,
} from '../content-engine/types.ts';
import { writeFileAtomic } from './atomic.ts';
import { today } from './auth.ts';
import {
  git,
  headOf,
  isTracked,
  pushWithRetry,
  rollback,
  snapshotIndex,
  type IndexSnapshot,
  type RestorePlan,
} from './git.ts';
import { rebuildIndex } from './search.ts';

export interface UploadedImage {
  fileName: string;
  bytes: Uint8Array;
}

export interface SaveDraft {
  kind: Kind;
  intent: 'create' | 'update';
  fields: Record<string, unknown>;
  blocks: Record<string, string>;
  image: UploadedImage | null;
}

export interface SaveRoots {
  repoRoot: string;
  contentRoot: string;
  imagesRoot: string;
  rebuild?: () => void;
}

/**
 * F-17：保存失败结果。`state: 'unknown'` 有两种来源：自动回滚也失败（code = rollback_failed）、
 * push 结果无法确认（code = push_state_unknown，阶段 1B）。端点必须按未知状态提示调用方，
 * 不得自动重试。
 */
export type SaveOutcome =
  | { ok: true; action: 'create' | 'update'; slug: string }
  | { ok: false; status: number; code: string; field?: string; state?: 'unknown' };

/** F-17：回滚失败的稳定错误码，JSON 端点与 HTML 文案都按它分流。 */
export const ROLLBACK_FAILED_CODE = 'rollback_failed';

/**
 * 阶段 1B：push 结果未知（远端可能已接受提交）时的稳定错误码。此时本地提交与文件保持原样，
 * 不调用 rollback（本地 reset 会让两侧分叉），由调用方人工核对远端后再处理，不得自动重试。
 */
export const PUSH_STATE_UNKNOWN_CODE = 'push_state_unknown';

// F-17：回滚自身失败时的稳定契约与日志字段。回滚失败意味着本地 HEAD / index / 工作区与远端
// 是否已接受本次提交都无法确认，所以固定返回 code=rollback_failed + state='unknown'，
// 而不是把异常冒泡成框架级 500。origin 记录是哪条失败路径触发了回滚（原始 code 或 'unexpected'）。
function rollbackFailed(origin: string, rollbackError: unknown, originalError?: unknown): SaveOutcome {
  console.error('[writeback] rollback failed; local and remote state unknown', {
    code: ROLLBACK_FAILED_CODE,
    state: 'unknown',
    origin,
    rollbackError,
    ...(originalError === undefined ? {} : { originalError }),
  });
  return { ok: false, status: 500, code: ROLLBACK_FAILED_CODE, state: 'unknown' };
}

// F-17 后续：写入规划阶段（目标路径形态 / stale 图片扫描 / help 目录扫描 / 还原计划读取）的异常
// 都发生在任何产品写入之前，HEAD / index / 工作区未被触碰，没有可回滚的状态，也不能调用 rollback。
// 统一转成既有保存失败契约，避免 readFileSync / readdirSync 直接 reject 成框架级 500；
// 原始异常进日志，不静默吞掉。
function planningFailed(context: string, error: unknown): SaveOutcome {
  console.error('[writeback] planning read failed; nothing was written', {
    code: 'write_failed',
    context,
    error,
  });
  return { ok: false, status: 500, code: 'write_failed' };
}

let tail: Promise<unknown> = Promise.resolve();

export function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(
    () => task(),
    () => task(),
  );
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function entryPath(roots: SaveRoots, kind: Kind, slug: string): string {
  return join(roots.contentRoot, kindDirectory(kind), `${slug}.md`);
}

function isSlugTaken(roots: SaveRoots, slug: string): boolean {
  return KINDS.some((kind) => existsSync(entryPath(roots, kind, slug)));
}

// F-01：Git 不跟踪空目录，干净 checkout 里五个 kind 目录与 public/images 都可能不存在。
// 目录按需创建：路径只来自 kindDirectory + 已校验的 slug，不引入新的路径拼接点。
function ensureDirectory(path: string): void {
  mkdirSync(path, { recursive: true });
}

// F-01：public/images 缺失时没有陈旧图片可清理，扫描不能把首次保存变成 ENOENT 失败。
function listStaleImages(roots: SaveRoots, slug: string, kept: string | null): string[] {
  let dirents: Dirent[];
  try {
    dirents = readdirSync(roots.imagesRoot, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }

  return dirents
    .filter((dirent) => {
      if (!dirent.isFile() || dirent.name === kept) return false;
      if (!dirent.name.startsWith(`${slug}.`)) return false;
      return (IMAGE_EXTENSIONS as readonly string[]).includes(dirent.name.slice(slug.length + 1));
    })
    .map((dirent) => join(roots.imagesRoot, dirent.name));
}

// F-03：读取侧要求 help.order 全仓唯一，写侧用同一事实源（content/help/*.md 的
// frontmatter.order）在任何落盘之前检查，两侧结论一致。excludePath 是本次写入的目标文件：
// update 保留自身原 order 必须放行。解析不了的兄弟文件本来就通不过读取侧校验，这里跳过。
function hasConflictingHelpOrder(contentRoot: string, order: number, excludePath: string): boolean {
  const directory = join(contentRoot, kindDirectory('help'));
  let names: string[];
  try {
    names = readdirSync(directory);
  } catch (error) {
    // 目录不存在（还没有任何 help）时没有冲突可言。
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }

  for (const name of names) {
    if (!name.endsWith('.md')) continue;
    const file = join(directory, name);
    if (file === excludePath) continue;
    try {
      const { frontmatter } = splitEntryFile(readFileSync(file, 'utf8'), file);
      const value = frontmatter.order;
      if (typeof value === 'number' && value === order) return true;
    } catch {
      // 跳过：该文件已经让读取侧 fail loud，不影响本次唯一性判定。
    }
  }

  return false;
}

// F-09：读取侧 loadRepository 以「文件名 sample-* 且 frontmatter sample: true」判定有效样例，
// 并强制总数不超过 SAMPLE_MAX_COUNT。写回路径不做同一预检时，第 11 个样例会先落盘 / commit /
// push，直到下一次读取才由校验抛错，全站页面 500（连编辑页自身都打不开）。
// 计数必须与读取侧同口径：非样例命名、缺 sample 标记的文件都不计入；样例候选文件读不动 /
// 解析不了时 fail closed（由调用方按 planningFailed 返回 write_failed），不能跳过计数绕过保护。
// excludePath 是本次写入的目标文件：update 保留自身不算新增样例。
function countExistingSamples(contentRoot: string, excludePath: string): number {
  let total = 0;
  for (const kind of KINDS) {
    const directory = join(contentRoot, kindDirectory(kind));
    let names: string[];
    try {
      names = readdirSync(directory);
    } catch (error) {
      // 目录不存在（还没有该类型内容）时没有样例可数；其余读取异常 fail closed。
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
    for (const name of names) {
      if (!name.endsWith('.md') || !name.startsWith(SAMPLE_SLUG_PREFIX)) continue;
      const file = join(directory, name);
      if (file === excludePath) continue;
      const { frontmatter } = splitEntryFile(readFileSync(file, 'utf8'), file);
      if (frontmatter.sample === true) total += 1;
    }
  }
  return total;
}

function imageExtension(fileName: string): string | null {
  const parts = fileName.split('.');
  if (parts.length !== 2) return null;
  const extension = parts[1] ?? '';
  return (IMAGE_EXTENSIONS as readonly string[]).includes(extension) ? extension : null;
}

// 引用既有图片（本次无上传）时的可用性判定：必须 stat 成功、是普通文件、大小在 (0, IMAGE_MAX_BYTES]。
// 与读取侧 assertImageUsable 同口径；上传分支的空文件 / 超限仍由既有 415 / 413 负责。
function isUsableExistingImage(path: string): boolean {
  try {
    const stats = statSync(path);
    return stats.isFile() && stats.size > 0 && stats.size <= IMAGE_MAX_BYTES;
  } catch {
    return false;
  }
}

function toRawEntry(
  draft: SaveDraft,
  actor: string,
  path: string,
  slug: string,
  imageName: string | null,
): RawEntry {
  const frontmatter: Record<string, unknown> = {
    ...draft.fields,
    slug,
    kind: draft.kind,
    author: actor,
    updatedAt: today(),
  };
  // 上传的图片必须写进 frontmatter：否则文件落了盘而词条从不引用它，前台永远显示不出来，
  // 而且那个文件从落地那一刻就是孤儿。表单的上传分支只产出 File，不会写 fields.image。
  if (imageName !== null) frontmatter.image = imageName;
  if (slug.startsWith(SAMPLE_SLUG_PREFIX)) frontmatter.sample = true;

  return {
    path,
    directoryKind: draft.kind,
    fileName: `${slug}.md`,
    frontmatter,
    body: renderBody(draft.kind, draft.blocks),
  };
}

export async function saveEntry(
  draft: SaveDraft,
  actor: string,
  roots: SaveRoots,
): Promise<SaveOutcome> {
  return withWriteLock(async (): Promise<SaveOutcome> => {
    const slug = draft.fields.slug;
    if (typeof slug !== 'string' || slug.length > SLUG_MAX_LENGTH || !SLUG_PATTERN.test(slug)) {
      return { ok: false, status: 400, code: 'invalid_field', field: 'slug' };
    }

    const path = entryPath(roots, draft.kind, slug);
    const existed = existsSync(path);

    if (draft.intent === 'create' && isSlugTaken(roots, slug)) {
      return { ok: false, status: 400, code: 'slug_taken', field: 'slug' };
    }
    if (draft.intent === 'update' && !existed) {
      return { ok: false, status: 404, code: 'entry_not_found' };
    }

    let imagePath: string | null = null;
    let imageName: string | null = null;
    if (draft.image !== null) {
      const extension = imageExtension(draft.image.fileName);
      if (extension === null || draft.image.bytes.byteLength === 0) {
        return { ok: false, status: 415, code: 'bad_image' };
      }
      if (draft.image.bytes.byteLength > IMAGE_MAX_BYTES) {
        return { ok: false, status: 413, code: 'image_too_large' };
      }
      imagePath = join(roots.imagesRoot, `${slug}.${extension}`);
      imageName = `${slug}.${extension}`;
    }

    let entry: Entry;
    try {
      entry = validateEntry(
        toRawEntry(draft, actor, path, slug, imageName),
        loadTaxonomy(roots.contentRoot),
      );
    } catch (error) {
      if (error instanceof ValidationError) {
        return { ok: false, status: 400, code: 'invalid_field', field: error.field };
      }
      throw error;
    }

    // F-03：help.order 必须全仓唯一（读取侧 loadRepository 如此要求）。冲突必须在任何内容 /
    // Git 副作用之前拒绝：否则会保存出 loadRepository 立刻抛错的仓库，全站页面 500，连编辑页
    // 自己都打不开，管理员只能手改文件。update 保持自身原 order 时目标文件被排除，不会被自己挡住。
    if (entry.kind === 'help' && entry.order !== null) {
      let conflicting: boolean;
      try {
        conflicting = hasConflictingHelpOrder(roots.contentRoot, entry.order, path);
      } catch (error) {
        // help 目录读取失败（非 ENOENT）：规划阶段拿不到唯一性结论，按保存失败契约返回。
        return planningFailed('help-order-scan', error);
      }
      if (conflicting) return { ok: false, status: 400, code: 'invalid_field', field: 'order' };
    }

    // F-09：样例数量是读取侧的全局不变量（有效样例 = 文件名 sample-* 且 sample: true，总数 ≤
    // SAMPLE_MAX_COUNT）。新建样例必须在任何内容 / Git 副作用之前用同一事实源预检：否则第 11 个
    // 样例保存成功后，下一次读取即抛 ValidationError，全站页面 500。
    // 只拦新增：update 自身已是样例时不新增样例，不能被数量上限误拒。
    if (draft.intent === 'create' && entry.sample) {
      let existingSamples: number;
      try {
        existingSamples = countExistingSamples(roots.contentRoot, path);
      } catch (error) {
        // 计数读不动 / 解析不了：拿不到可靠的样例总数，fail closed，不进入任何产品写入。
        return planningFailed('sample-count', error);
      }
      if (existingSamples >= SAMPLE_MAX_COUNT) {
        return { ok: false, status: 400, code: 'sample_limit', field: 'sample' };
      }
    }

    // 引用既有图片（本次没上传）时文件必须真实可用：读取侧 loadRepository 会 fail loud，
    // 写侧若放过，就会保存出「编辑页自身也 500」的坏状态，管理员无法用 UI 修复（ITEM-1 2.2 续）。
    if (
      entry.image !== null &&
      imagePath === null &&
      !isUsableExistingImage(join(roots.imagesRoot, entry.image))
    ) {
      return { ok: false, status: 400, code: 'invalid_field', field: 'image' };
    }

    const action = existed ? 'update' : 'create';

    // 同一 slug 下不再被引用的图片：勾选移除、换扩展名，都会在这里被清理（DEC-12 无孤儿图片）。
    // 只清理 `<slug>.<合法小写扩展名>` 的普通文件：`<slug>.json` / `<slug>.bak` / 目录 / 符号链接
    // 一律不动，否则会误删无关数据，目录还会让 readFileSync 抛 EISDIR（ITEM-5 评审 R5）。
    let staleImages: string[];
    try {
      staleImages = listStaleImages(roots, slug, entry.image);
    } catch (error) {
      // 图片目录扫描失败（非 ENOENT）：拿不到陈旧图片清单，规划阶段失败，按契约返回。
      return planningFailed('stale-image-scan', error);
    }

    // 阶段 1B：stale 清单里可能有从未被 Git 跟踪的孤儿图（例如此前保存失败 / 手工遗留）。
    // 它们可以随保存删除，但不能进入 `git add` / 还原计划：`git add -- <已删除且未跟踪的
    // 路径>` 会以 pathspec 错误失败，让后续每次保存都在同一处 500。跟踪探测只读、无副作用；
    // 探测拿不到结论（仓库不可用 / 超时）时 fail closed，不能按未跟踪猜。
    let trackedStaleImages: string[];
    try {
      trackedStaleImages = [];
      for (const stale of staleImages) {
        if (await isTracked(roots.repoRoot, relative(roots.repoRoot, stale))) {
          trackedStaleImages.push(stale);
        }
      }
    } catch (error) {
      return planningFailed('stale-image-tracked', error);
    }

    // F-17 后续：Git 无 HEAD（`git init` 后从未 commit）或仓库不可用时 headOf 只返回空串；
    // rollback 的 `git reset --mixed <preHead>` 没有可用目标 ref，任何产品写入都会以
    // rollback_failed / state=unknown 收场。必须在任何产品写入之前 fail closed，
    // 与 planningFailed 的其他分支一致：没有可回滚的状态，不能调用 rollback。
    let preHead = '';
    try {
      preHead = await headOf(roots.repoRoot);
    } catch (error) {
      return planningFailed('head-of', error);
    }
    if (preHead === '') {
      return planningFailed('head-of', new Error('cannot read git HEAD: empty output'));
    }
    // 在 git add 之前拍下调用方的 index 快照：rollback 的 reset --mixed 会清空整个 index，
    // 失败回滚必须把无关的已有 staged 改动（增/改/删）原样放回。
    let indexSnapshot: IndexSnapshot;
    try {
      indexSnapshot = await snapshotIndex(roots.repoRoot);
    } catch (error) {
      // 快照失败发生在任何产品写入之前：按既有保存失败契约返回；此时没有快照可恢复，
      // 不能调用 rollback；原始异常进日志，不静默吞掉。
      return planningFailed('index-snapshot', error);
    }
    let restore: RestorePlan;
    // push 结果未知时不能 reset HEAD，但未跟踪的 stale 图片没有进入本地提交：单独记下原字节，
    // 情况未知时 best-effort 放回，避免「无法确认远端」把合法孤儿图永久删除。
    const untrackedStaleImages: { path: string; bytes: Uint8Array }[] = [];
    try {
      restore = [{ path, previous: existed ? readFileSync(path, 'utf8') : null }];
      if (imagePath !== null) {
        restore.push({
          path: imagePath,
          previous: existsSync(imagePath) ? readFileSync(imagePath) : null,
        });
      }
      // stale 图片（已跟踪与未跟踪）全部进还原计划：失败回滚必须把保存前的工作区原样放回；
      // 未跟踪的孤儿图没有提交可依赖，只恢复已跟踪的会让它永久丢失。只有已跟踪的进 git add /
      // commit 的 pathspec（未跟踪路径会让 `git add` 以 pathspec 错误失败）。
      const trackedStaleSet = new Set(trackedStaleImages);
      for (const stale of staleImages) {
        const previous = readFileSync(stale);
        restore.push({ path: stale, previous });
        if (!trackedStaleSet.has(stale)) untrackedStaleImages.push({ path: stale, bytes: previous });
      }
    } catch (error) {
      // 目标路径形态错误（例如 update 的目标是个目录）或读取失败：仍处于规划阶段，无产品写入。
      return planningFailed('restore-plan', error);
    }

    const failed = async (status: number, code: string): Promise<SaveOutcome> => {
      try {
        await rollback(roots.repoRoot, preHead, restore, indexSnapshot);
      } catch (error) {
        // F-17：回滚失败不是普通 write_failed / push_conflict：本地 / 远端状态未知，
        // 必须返回稳定 outcome，不能让异常冒泡成框架级 500。
        return rollbackFailed(code, error);
      }
      return { ok: false, status, code };
    };

    // 序列化是纯函数，放在 try 外：它抛错属于真正的代码缺陷，必须原样冒泡，
    // 不能被下面的「产品写入失败」分支映射成 write_failed。
    const serialized = serializeEntry(entry);
    try {
      // F-01：Git 不跟踪空目录，干净 checkout 里 content/{kind} 与 public/images 可能整体缺失。
      // 目录创建放在这里（校验与快照都已通过、尚无任何产品写入）：失败按既有保存失败契约返回，
      // 此时没有文件被写入，HEAD / index 未被触碰，不需要回滚。
      try {
        ensureDirectory(dirname(path));
        if (imagePath !== null) ensureDirectory(roots.imagesRoot);
      } catch (error) {
        // 目录创建失败发生在任何文件写入之前：HEAD / index 未被触碰，不需要回滚；
        // 原始异常必须进日志（不静默吞掉），端点层按既有 write_failed 契约稳定映射。
        console.error('[writeback] cannot create target directory; nothing was written', {
          code: 'write_failed',
          context: 'ensure-directory',
          error,
        });
        return { ok: false, status: 500, code: 'write_failed' };
      }

      writeFileAtomic(path, serialized);
      if (imagePath !== null && draft.image !== null) writeFileAtomic(imagePath, draft.image.bytes);
      for (const stale of staleImages) rmSync(stale);

      // git add / commit 的路径清单只含可归因到 Git 的路径：未跟踪的孤儿图已直接删除，
      // 放进 pathspec 会让 `git add` 以「did not match any files」失败。
      const staged = [path, ...(imagePath === null ? [] : [imagePath]), ...trackedStaleImages].map(
        (file) => relative(roots.repoRoot, file),
      );
      if (!(await git(['add', '--', ...staged], roots.repoRoot)).ok) {
        return await failed(500, 'write_failed');
      }

      const message = `content(${draft.kind}/${slug}): ${action} by ${actor}`;
      // 必须显式限定本次保存的路径：不带 pathspec 的 commit 会连同调用前 index 里已有的
      // 无关 staged 改动一起提交并推送（ITEM-5 change review R1）。--only 只提交
      // 列出的路径（取工作区内容），其余 index 条目保持 staged；--allow-empty 语义不变。
      if (!(await git(['commit', '--allow-empty', '--only', '-m', message, '--', ...staged], roots.repoRoot)).ok) {
        return await failed(500, 'write_failed');
      }

      const pushState = await pushWithRetry(roots.repoRoot);
      if (pushState === 'conflict') {
        return await failed(409, 'push_conflict');
      }
      // 阶段 1B：push 结果未知（远端不可达 / ls-remote / fetch / 解析失败 / 超时）时远端可能
      // 已经接受了这次提交。绝不能 rollback：本地 reset + 文件还原会让本地与远端分叉。
      // 保持本地提交与文件原样，返回稳定的未知状态；调用方不得自动重试，需人工核对远端。
      if (pushState === 'unknown') {
        console.error(
          '[writeback] push state unknown; remote may already have the commit - not rolling back, do not retry',
          { code: PUSH_STATE_UNKNOWN_CODE, state: 'unknown' },
        );
        // 未知状态不允许 reset HEAD（会让本地与远端分叉），但未跟踪的 stale 图片只存在于
        // 工作区、没有进入本地提交：best-effort 放回，避免被这次未知状态永久删除。
        // 放回失败只记日志，绝不把 unknown 升级成 rollback_failed，也不自动重试。
        for (const file of untrackedStaleImages) {
          try {
            // pull --rebase 的 worktree 操作会清掉「变空」的目录（目录里最后一个被跟踪图片随本次
            // 保存删除时）：父目录可能已不存在，写回前按需重建，否则 best-effort 恢复会以 ENOENT
            // 失败、孤儿图仍永久丢失。恢复失败仍只记日志，绝不升级成 rollback_failed。
            mkdirSync(dirname(file.path), { recursive: true });
            writeFileSync(file.path, file.bytes);
          } catch (error) {
            console.error(
              '[writeback] could not restore untracked stale image after unknown push state; file was not committed',
              { path: file.path, error },
            );
          }
        }
        return { ok: false, status: 503, code: PUSH_STATE_UNKNOWN_CODE, state: 'unknown' };
      }
    } catch (error) {
      try {
        await rollback(roots.repoRoot, preHead, restore, indexSnapshot);
      } catch (rollbackError) {
        // F-17：回滚也失败，本地 / 远端状态未知；原始异常与回滚异常都进日志，
        // 但不再把未分类异常重新抛成框架级 500。
        return rollbackFailed('unexpected', rollbackError, error);
      }
      // 回滚成功：产品写入（落盘 / 清理 / git add / commit / push）已经恢复到保存前状态，
      // 这是明确的保存失败而不是未知异常。原始异常进日志（不静默吞掉），端点层按既有
      // write_failed 契约稳定映射为 JSON / HTML，不再裸 500。
      console.error('[writeback] product write failed; rollback restored the previous state', {
        code: 'write_failed',
        error,
      });
      return { ok: false, status: 500, code: 'write_failed' };
    }

    (roots.rebuild ?? rebuildIndex)();
    return { ok: true, action, slug };
  });
}
