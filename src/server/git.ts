import { execFile } from 'node:child_process';
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';

export interface GitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

export type RestorePlan = { path: string; previous: string | Uint8Array | null }[];

/**
 * 保存开始前 Git index 的逐字节快照。rollback 里的 `git reset --mixed` 会把整个 index
 * 重置回 preHead，调用方原有的 staged 改动（增/改/删）会随之丢失；rollback 末尾用这份
 * 快照把它原样放回。`bytes === null` 表示快照时 index 文件不存在，恢复时应删除它。
 */
export interface IndexSnapshot {
  path: string;
  bytes: Uint8Array | null;
}

const TIMEOUT_MS = 30_000;

/**
 * 阶段 1B：推送结果三态。`pushed` / `conflict` 是能明确归因的远端状态；
 * `unknown` 表示无法确认（远端不可达 / ls-remote / fetch / 输出解析失败 / 超时），
 * 此时远端可能已经接受了提交，调用方不得按 conflict 回滚。
 */
export type PushOutcome = 'pushed' | 'conflict' | 'unknown';

function childEnv(): NodeJS.ProcessEnv {
  return { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'echo', LC_ALL: 'C' };
}

interface GitRun extends GitResult {
  /** 子进程退出码；spawn 失败或超时被信号杀死时为 null（无法归因，调用方 fail closed）。 */
  exitCode: number | null;
}

function gitRun(args: string[], cwd: string): Promise<GitRun> {
  return new Promise((resolve) => {
    execFile('git', args, { cwd, env: childEnv(), timeout: TIMEOUT_MS }, (error, stdout, stderr) => {
      const exitCode = error === null ? 0 : typeof error.code === 'number' ? error.code : null;
      resolve({ ok: error === null, stdout, stderr, exitCode });
    });
  });
}

export function git(args: string[], cwd: string): Promise<GitResult> {
  return gitRun(args, cwd);
}

// F-17 后续：`git init` 后从未 commit 的仓库里 `git rev-parse HEAD` 会把未解析的实参 'HEAD'
// 原样回显到 stdout、同时以 128 退出。只看 stdout 会把字面量当成 preHead，写回层随后用
// `git reset --mixed HEAD` 回滚，必然失败并冒泡成 rollback_failed / 状态未知。
// 契约：仓库不可用或没有 HEAD 时一律返回空串，让调用方在任何产品写入之前 fail closed。
export async function headOf(cwd: string): Promise<string> {
  const result = await git(['rev-parse', 'HEAD'], cwd);
  if (!result.ok) return '';
  return result.stdout.trim();
}

/**
 * 阶段 1B：只读的 Git 跟踪检查（供写回层区分已跟踪 / 未跟踪的 stale 图片）。
 * `git ls-files --error-unmatch -- <path>` 退出码 0 = 已跟踪，退出码 1 = 明确未跟踪；
 * 其余情况（仓库不可用 / spawn 失败 / 超时）无法确认，抛错让调用方 fail closed。
 * 不碰 index / 工作区 / HEAD。
 */
export async function isTracked(cwd: string, path: string): Promise<boolean> {
  const result = await gitRun(['ls-files', '--error-unmatch', '--', path], cwd);
  if (result.ok) return true;
  if (result.exitCode === 1) return false;
  throw new Error(
    `cannot tell whether git tracks ${path}: ${result.stderr.trim() || result.stdout.trim() || `exit ${result.exitCode}`}`,
  );
}

// `git rebase --abort` 在没有 rebase 进行中时也会以非零退出：这种“无事可做”必须保持无害。
// 只有确实处于 rebase 中且 abort 失败时才算真失败，调用方不能在这种情况下假装回滚成功。
async function rebaseInProgress(cwd: string): Promise<boolean> {
  for (const name of ['rebase-merge', 'rebase-apply']) {
    const result = await git(['rev-parse', '--git-path', name], cwd);
    const path = result.stdout.trim();
    if (result.ok && path !== '' && existsSync(resolve(cwd, path))) return true;
  }
  return false;
}

export async function abortRebase(cwd: string): Promise<void> {
  const result = await git(['rebase', '--abort'], cwd);
  if (result.ok || !(await rebaseInProgress(cwd))) return;
  throw new Error(`cannot abort rebase: ${result.stderr.trim() || result.stdout.trim()}`);
}

// 首次 push 失败后是否还有未提交状态（staged / 未 staged / 未跟踪）。
// `git pull --rebase` 在脏工作区上要么直接失败，要么在 rebase.autostash 打开时
// 暂存并改写调用方的状态；两种都不该出现在写回失败路径里，所以读不到状态也要 fail closed。
async function hasUncommittedState(cwd: string): Promise<boolean> {
  const result = await git(['status', '--porcelain'], cwd);
  return !result.ok || result.stdout.trim() !== '';
}

// 单个 push endpoint 的只读确认：明确回答「含 / 不含要核对的提交」，回答不了就是 unknown。
// ls-remote / fetch / 解析失败 / 超时都属于「确认不了」，绝不能折叠成 conflict。
async function confirmEndpoint(
  cwd: string,
  endpoint: string,
  ref: string,
  branch: string,
  commit: string,
): Promise<PushOutcome> {
  const listed = await git(['ls-remote', endpoint, ref], cwd);
  if (!listed.ok) return 'unknown';
  const lines = listed.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const remoteTip = lines
    .map((line) => line.split(/\s+/))
    .find((parts) => parts[1] === ref)?.[0];
  if (remoteTip === undefined) {
    // 远端可达、输出为空：该 ref 在远端不存在（push 本该创建它却失败了）→ 明确不含要核对的提交；
    // 输出非空却没有匹配行属于解析失败 → unknown。
    return lines.length === 0 ? 'conflict' : 'unknown';
  }
  if (remoteTip === commit) return 'pushed';

  // 远端 tip 领先且包含要核对的提交（首次 push 其实已被接受、随后他人又推进）：
  // 有界的 fetch 后用祖先关系确认，而不是只看 tip 是否相等。
  // 这里必须核对调用方指定的提交（rebase 进行中时是原提交 preRetryHead），不能用 HEAD：
  // 被 rebase 改写 / 分离的 HEAD 不是本次要推送的提交，祖先判定会得出错误结论。
  if (!(await git(['fetch', endpoint, branch], cwd)).ok) return 'unknown';
  const ancestor = await gitRun(['merge-base', '--is-ancestor', commit, 'FETCH_HEAD'], cwd);
  if (ancestor.ok) return 'pushed';
  // `merge-base --is-ancestor` 以退出码 1 明确回答「不是祖先」→ 远端不含要核对的提交；
  // 其余退出码（128 / spawn 失败 / 超时）是真实错误，无法下结论。
  return ancestor.exitCode === 1 ? 'conflict' : 'unknown';
}

/**
 * 首次 push 失败时、任何 pull/rebase 之前由 git 解析出的真实 push 目标。
 * `remote` 是远端名，`branch` 是分支名，`ref` 是 ls-remote 比对的完整 ref。
 */
interface PushDestination {
  remote: string;
  branch: string;
  ref: string;
}

// 裸 `git push` 的目标不一定等于 `@{upstream}` 的 fetch 目标：pushurl / pushRemote /
// remote.pushDefault / pushInsteadOf 都可能把 push 指到别的远端或 URL。只认 git 自己
// 解析出的 push 目标（`@{push}`）；解析不出时无法知道该确认哪个远端 → null，调用方按
// unknown 处理。不回退 `@{upstream}`：branch.<name>.pushRemote / remote.pushDefault 与
// upstream 不同的组合里会核对错远端，把已落地的推送误判成 conflict 并触发回滚。
//
// 必须在任何 pull/rebase 之前调用：rebase 会让 HEAD 分离，之后 `@{push}` 解析不出来。
async function resolvePushDestination(cwd: string): Promise<PushDestination | null> {
  const pushRef = await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{push}'], cwd);
  if (!pushRef.ok) return null;
  const destination = pushRef.stdout.trim();
  const separator = destination.indexOf('/');
  if (separator <= 0 || separator === destination.length - 1) return null;
  const branch = destination.slice(separator + 1);
  return {
    remote: destination.slice(0, separator),
    branch,
    ref: `refs/heads/${branch}`,
  };
}

/**
 * 待核对的提交候选（远端只读确认的输入）：
 * - `current`：本次保存当前对应的提交。rebase 成功结束后是被改写后的 HEAD；rebase 停在冲突上时
 *   HEAD 已分离 / 被改写、不代表本次保存，调用方改用 preRetryHead 作为 current。
 * - `preRetryHead`：首次 push 失败后、任何 pull/rebase 之前固定的原提交；与 current 相同或拿不到
 *   时为 null。它与 current 不同意味着 rebase 已把原提交改写成了新 HEAD。
 *
 * 两个候选必须分开核对：首次 push 可能已被某个 push endpoint 接受（那里只有原始提交），
 * 而随后 fetch/upstream 的新提交会让本地 rebase 改写 HEAD——只核对新 HEAD 会得出 conflict。
 */
interface RemoteCandidates {
  current: string;
  preRetryHead: string | null;
}

/**
 * 解析要核对的提交候选。rebase 停在冲突上时本次提交还在重放队列里、HEAD 已分离 / 被改写，
 * 只能核对 rebase 前记录的原提交；拿不到就返回 null（调用方按 unknown 处理，绝不降级成 conflict）。
 * rebase 已结束（或未开始）时以当前 HEAD 为主候选，同时带上 rebase 前的原提交作为第二候选：
 * 首次 push 可能已被 push endpoint 接受，只核对新 HEAD 会把「原提交已在远端」误判成 conflict。
 */
async function resolveRemoteCandidates(
  cwd: string,
  preRetryHead: string,
): Promise<RemoteCandidates | null> {
  if (await rebaseInProgress(cwd)) {
    if (preRetryHead === '') return null;
    return { current: preRetryHead, preRetryHead: null };
  }
  const head = await git(['rev-parse', 'HEAD'], cwd);
  const current = head.stdout.trim();
  if (!head.ok || current === '') return null;
  return {
    current,
    preRetryHead: preRetryHead === '' || preRetryHead === current ? null : preRetryHead,
  };
}

/**
 * 远端状态确认（ITEM-5 评审 R4；阶段 1B 扩展为三态；只读复核后不再按 rebase 状态短路）：
 * `git push` 返回失败 ≠ 远端没收到——execFile 超时或连接中断时，远端可能已经接受了这次推送；
 * 此时按 conflict 回滚会让本地与远端分叉。这里只做只读确认：`ls-remote` 比对远端 tip 与要核对的
 * 提交，必要时 `fetch` + `merge-base --is-ancestor` 判断该提交是否已在远端历史里。
 * 确认本身不创建提交、不 reset、不碰工作区。
 *
 * 要核对哪些提交由调用方给出（见 RemoteCandidates）：rebase 停在冲突上时 HEAD 已被改写 / 分离，
 * 继续核对它会得出错误结论（远端明明已接受原提交，却被判 conflict 并回滚），因此调用方传入
 * preRetryHead 作为 current；rebase 成功结束后 HEAD 是原提交的等价改写，但首次 push 可能已经把
 * 原提交送上了某个 push endpoint——此时远端与本地分叉，必须返回 unknown（保留本地状态、
 * 要求人工核对），绝不能判 conflict 触发回滚。只有当前提交被某个 endpoint 明确包含才是完全成功。
 *
 * 三态契约：
 * - 'pushed'：至少一个真实 push endpoint 明确包含当前提交（tip 相等，或 fetch 后祖先关系成立）。
 * - 'unknown'：原提交已被远端接受而当前提交没有（rebase 改写后分叉，需人工核对）；或任何一步
 *   无法确认（提交解析失败 / push 目标解析失败 / 远端不可达 / get-url / ls-remote / fetch /
 *   输出解析失败 / 超时）。调用方必须保留本地提交、不得回滚。
 * - 'conflict'：全部真实 push endpoint 都成功核对，且两个候选都明确不在远端。
 */
async function confirmRemoteState(
  cwd: string,
  destination: PushDestination | null,
  candidates: RemoteCandidates | null,
): Promise<PushOutcome> {
  // 解析不出要核对的提交（rebase 中拿不到原提交 / HEAD 不可用）→ 无法确认，不是 conflict。
  if (candidates === null) return 'unknown';

  // 解析不出真实 push 目标（@{push} 失败 / 名字不是 remote/branch 形态）时无法知道该确认哪个
  // 远端 → unknown，不回退 upstream 猜测。
  if (destination === null) return 'unknown';
  const { remote, branch, ref } = destination;

  // 确认必须打到 push 真正使用的 URL，而不是远端名的 fetch URL：两者不同时（pushurl /
  // pushInsteadOf 等），查 fetch URL 会核对错对象，把已落地的推送误报成 conflict。
  // 一个远端可以配置多个 pushurl（多镜像）：`--all` 取全部 endpoint 逐个只读核对，
  // 每个 endpoint 都可能只包含两个候选中的一个（首次 push 已被接受 + rebase 改写 HEAD）；
  // 任一 endpoint 无法确认（ls-remote / fetch / 输出解析失败 / 超时）且没有已确认的 pushed
  // 时必须是 unknown，不能把「查不到」当成 conflict。get-url 自身失败同样 unknown，不按远端名猜测。
  const pushUrls = await git(['remote', 'get-url', '--all', '--push', remote], cwd);
  if (!pushUrls.ok) return 'unknown';
  const endpoints = pushUrls.stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (endpoints.length === 0) return 'unknown';

  // 两个候选分开核对，当前提交优先：它被任一 endpoint 明确包含即整次保存成功（pushed）。
  let preRetryPushed = false;
  let unconfirmed = false;
  for (const endpoint of endpoints) {
    const current = await confirmEndpoint(cwd, endpoint, ref, branch, candidates.current);
    if (current === 'pushed') return 'pushed';
    if (current === 'unknown') unconfirmed = true;

    // 原提交被远端接受、而当前提交没有被确认：首次 push 已落定但本地 rebase 改写了 HEAD，
    // 远端与本地已经分叉。既不是成功，也不是「远端不含本次保存」的 conflict——必须按 unknown
    // 交人工核对，绝不能回滚。已确认原提交被接受后无需再查其余 endpoint：其余结果只可能是
    // pending 的 current 命中（上面已返回 pushed）或 unknown。
    if (candidates.preRetryHead === null || preRetryPushed) continue;
    const preRetry = await confirmEndpoint(cwd, endpoint, ref, branch, candidates.preRetryHead);
    if (preRetry === 'pushed') preRetryPushed = true;
    else if (preRetry === 'unknown') unconfirmed = true;
  }
  if (preRetryPushed) return 'unknown';
  // 只有全部 endpoint 都成功核对、且两个候选都明确不含时才宣告 conflict。
  return unconfirmed ? 'unknown' : 'conflict';
}

export async function pushWithRetry(cwd: string): Promise<PushOutcome> {
  if ((await git(['push'], cwd)).ok) return 'pushed';
  // 首次 push 失败：在任何 pull/rebase 之前固定「要核对的提交」与「真实 push 目标」。
  // rebase 会改写 / 分离 HEAD，之后既拿不回原提交，也解析不出 `@{push}`（detached HEAD）。
  const preRetryHead = await headOf(cwd);
  const destination = await resolvePushDestination(cwd);
  // 仓库不干净（例如 R1 的 commit --only 留下的无关 staged 条目）：不执行 pull --rebase
  // （脏状态下要么失败、要么 autostash 改写调用方状态），但在宣告 conflict 之前先做只读远端确认：
  // 若这次 push 其实已被远端接受，回滚会让本地与远端分叉。
  if (await hasUncommittedState(cwd)) {
    return confirmRemoteState(cwd, destination, await resolveRemoteCandidates(cwd, preRetryHead));
  }
  if (!(await git(['pull', '--rebase'], cwd)).ok) {
    const outcome = await confirmRemoteState(
      cwd,
      destination,
      await resolveRemoteCandidates(cwd, preRetryHead),
    );
    // 原提交已在某个 push endpoint 上落定时，rebase 已没有继续的意义：冲突标记会污染刚保存的
    // 内容，分支也会停在半途。abort 把分支与工作区恢复到 preRetryHead（不移动提交），
    // 调用方拿到的是「提交已推送 + 本地干净」的一致状态。
    if (outcome !== 'pushed') return outcome;
    try {
      await abortRebase(cwd);
      return 'pushed';
    } catch {
      // abort 失败且 rebase 仍在进行：本地状态不可信，不能宣告成功。unknown 不触发回滚，
      // 本地提交与远端已确认的提交都原样保留（见 confirmRemoteState 的三态契约）。
      return 'unknown';
    }
  }
  if ((await git(['push'], cwd)).ok) return 'pushed';
  // 两次 push 都失败：宣告 conflict 之前先向远端确认这次提交是否其实已被接受。
  // pull --rebase 已成功结束，HEAD 是原提交 rebase 后的等价提交；但首次 push 可能已经把原提交
  // 送上了某个 push endpoint（此后 fetch/upstream 的新提交让本地 rebase 改写了 HEAD）。
  // 只核对新 HEAD 会把「远端只有原提交」误判成 conflict 并回滚，让两侧永久分叉，因此两个候选
  // 都交给 confirmRemoteState：当前 HEAD 命中才是 pushed，只有原提交命中则 unknown。
  return confirmRemoteState(cwd, destination, await resolveRemoteCandidates(cwd, preRetryHead));
}

// 用 Git 自己解析出的 index 路径做快照（兼容 worktree / GIT_INDEX_FILE），
// 快照只驻留内存，不产生需要清理的临时文件。
export async function snapshotIndex(cwd: string): Promise<IndexSnapshot> {
  const result = await git(['rev-parse', '--git-path', 'index'], cwd);
  const path = result.stdout.trim();
  if (!result.ok || path === '') {
    throw new Error(`cannot resolve git index path: ${result.stderr.trim()}`);
  }
  const resolved = resolve(cwd, path);
  return { path: resolved, bytes: existsSync(resolved) ? readFileSync(resolved) : null };
}

// 清理路径上的次生错误（close / 删锁失败）不能掩盖最初的失败，所以全部吞掉、只保留原始错误。
function closeQuietly(fd: number): void {
  try {
    closeSync(fd);
  } catch {
    // 保留调用方的原始错误
  }
}

function removeLockQuietly(lockPath: string): void {
  try {
    rmSync(lockPath, { force: true });
  } catch {
    // 保留调用方的原始错误
  }
}

/**
 * 按 Git 自己的协议恢复 index：独占创建 `index.lock` → 写入并 fsync → rename 覆盖 index。
 * 直接 writeFileSync 会让并发的 Git 读者看到半截 index，rename 在同一文件系统内是原子的。
 * 已有 index.lock（别的 Git 进程正在写）时 fail closed：既不覆盖 index，也不清理别人的锁。
 */
export function restoreIndex(snapshot: IndexSnapshot): void {
  const lockPath = `${snapshot.path}.lock`;

  if (snapshot.bytes === null) {
    // 快照时 index 不存在：确认没有并发锁之后，才删除 Git 期望的 index 文件。
    if (existsSync(lockPath)) {
      throw new Error(`cannot remove git index: lock exists at ${lockPath}`);
    }
    rmSync(snapshot.path, { force: true });
    return;
  }

  let fd: number;
  try {
    fd = openSync(lockPath, 'wx');
  } catch (error) {
    throw new Error(`cannot create git index lock at ${lockPath}: ${String(error)}`);
  }

  try {
    let written = 0;
    while (written < snapshot.bytes.byteLength) {
      written += writeSync(fd, snapshot.bytes, written);
    }
    fsyncSync(fd);
  } catch (error) {
    closeQuietly(fd);
    removeLockQuietly(lockPath);
    throw error;
  }

  try {
    closeSync(fd);
  } catch (error) {
    // close 失败时锁还没被 rename 消耗掉：清掉自己创建的锁，但不掩盖 close 的原始错误。
    closeQuietly(fd);
    removeLockQuietly(lockPath);
    throw error;
  }

  try {
    renameSync(lockPath, snapshot.path);
  } catch (error) {
    removeLockQuietly(lockPath);
    throw error;
  }
}

export async function rollback(
  cwd: string,
  toHead: string,
  restore: RestorePlan,
  index: IndexSnapshot,
): Promise<void> {
  let firstError: unknown;
  const capture = (error: unknown): void => {
    if (firstError === undefined) firstError = error;
  };

  try {
    // abort 失败且 rebase 仍在进行时状态未知：不继续 reset，直接上报（见 abortRebase）。
    await abortRebase(cwd);
    const reset = await git(['reset', '--mixed', toHead], cwd);
    if (!reset.ok) {
      throw new Error(
        `rollback: git reset --mixed ${toHead} failed: ${reset.stderr.trim() || reset.stdout.trim()}`,
      );
    }
  } catch (error) {
    capture(error);
  } finally {
    // 文件还原与 index 快照恢复都是 best effort：单个失败不阻断后续恢复，最后上报第一个错误。
    for (const file of restore) {
      try {
        if (file.previous === null) {
          rmSync(file.path, { force: true });
        } else {
          // pull --rebase 的 worktree 操作会清掉「变空」的目录（例如本次保存删掉了目录里最后一个
          // 被跟踪图片）：父目录可能已经不存在，必须在写回前按需重建，否则已跟踪 stale 图片与
          // 目标文件的还原会以 ENOENT 失败，把明确的 conflict 变成 rollback_failed。
          mkdirSync(dirname(file.path), { recursive: true });
          writeFileSync(file.path, file.previous);
        }
      } catch (error) {
        capture(error);
      }
    }
    try {
      // reset --mixed 会清掉调用方保存前的 staged 状态，放回保存前的 index 快照。
      restoreIndex(index);
    } catch (error) {
      capture(error);
    }
  }

  if (firstError !== undefined) throw firstError;
}
