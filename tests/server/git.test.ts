import { execFileSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  abortRebase,
  git,
  headOf,
  isTracked,
  pushWithRetry,
  restoreIndex,
  rollback,
  snapshotIndex,
} from '../../src/server/git.ts';

// writeSync / fsyncSync / renameSync 失败无法用真实 fs 触发，用一次性 mock 观测 restoreIndex 的锁清理路径。
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    closeSync: vi.fn(actual.closeSync),
    fsyncSync: vi.fn(actual.fsyncSync),
    renameSync: vi.fn(actual.renameSync),
    rmSync: vi.fn(actual.rmSync),
    writeSync: vi.fn(actual.writeSync),
  };
});

function run(args: string[], cwd: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

function makeRepo(): { repo: string; remote: string; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'biobox-git-'));
  const remote = join(root, 'remote.git');
  const repo = join(root, 'repo');

  mkdirSync(remote);
  execFileSync('git', ['init', '--bare', '-b', 'main'], { cwd: remote });
  mkdirSync(repo);
  run(['init', '-b', 'main'], repo);
  run(['config', 'user.email', 'tester@example.com'], repo);
  run(['config', 'user.name', 'tester'], repo);
  run(['config', 'commit.gpgsign', 'false'], repo);
  writeFileSync(join(repo, 'a.md'), 'a\n', 'utf8');
  run(['add', '.'], repo);
  run(['commit', '-m', 'init'], repo);
  run(['remote', 'add', 'origin', remote], repo);
  run(['push', '-u', 'origin', 'main'], repo);

  return { repo, remote, root };
}

function cloneOf(remote: string, root: string, name: string): string {
  const target = join(root, name);
  execFileSync('git', ['clone', remote, target], { encoding: 'utf8' });
  run(['config', 'user.email', 'other@example.com'], target);
  run(['config', 'user.name', 'other'], target);
  run(['config', 'commit.gpgsign', 'false'], target);
  return target;
}

// push 端点与 fetch 端点可以是两个仓库（pushurl / pushRemote / pushInsteadOf 都能造成这种形态）。
// 这里给 origin 单独配一个 pushurl，用来验证确认步骤打的是 push 端点而不是 fetch URL。
function makeRepoWithPushUrl(): { repo: string; fetchRemote: string; pushRemote: string; root: string } {
  const { repo, remote, root } = makeRepo();
  const pushRemote = join(root, 'push.git');
  execFileSync('git', ['init', '--bare', '-b', 'main', pushRemote], { encoding: 'utf8' });
  run(['remote', 'set-url', '--push', 'origin', pushRemote], repo);
  return { repo, fetchRemote: remote, pushRemote, root };
}

const status = (repo: string): string => run(['status', '--porcelain'], repo);

// 用一个代理 git 让指定子命令失败、其余命令仍打到真实 git。
// condition 是作用于 "$1"/"$2" 的 POSIX test 表达式，例如 '[ "$1" = reset ] && [ "$2" = --mixed ]'。
async function withFailingGitCommand(condition: string, body: () => Promise<void>): Promise<void> {
  const directory = mkdtempSync(join(tmpdir(), 'biobox-git-shim-'));
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  writeFileSync(
    join(directory, 'git'),
    `#!/bin/sh\nif ${condition}; then\n  echo "shim: refusing $1 $2" 1>&2\n  exit 1\nfi\nexec "${real}" "$@"\n`,
    { mode: 0o755 },
  );

  const original = process.env.PATH;
  process.env.PATH = `${directory}:${original ?? ''}`;
  try {
    await body();
  } finally {
    process.env.PATH = original;
    rmSync(directory, { recursive: true, force: true });
  }
}

describe('git 层：调用方式', () => {
  it('无 shell：参数里的分号不会被解释执行', async () => {
    const { repo, root } = makeRepo();
    const marker = join(root, 'INJECTED');

    await git(['status', `; touch ${marker}`], repo);

    expect(existsSync(marker)).toBe(false);
  });

  it('环境固定 GIT_TERMINAL_PROMPT=0（用假 git 观测子进程实际收到的环境）', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'biobox-git-env-'));
    const fake = join(directory, 'git');
    writeFileSync(fake, '#!/bin/sh\nprintf \'%s|%s\' "$GIT_TERMINAL_PROMPT" "$1"\n', {
      mode: 0o755,
    });

    const original = process.env.PATH;
    process.env.PATH = `${directory}:${original ?? ''}`;
    try {
      const result = await git(['status'], directory);
      expect(result.stdout).toBe('0|status');
    } finally {
      process.env.PATH = original;
    }
  });

  it('命令失败不抛异常，只返回 ok: false', async () => {
    const { repo } = makeRepo();
    const result = await git(['rev-parse', '--verify', 'nope'], repo);
    expect(result.ok).toBe(false);
    expect(result.stderr.length).toBeGreaterThan(0);
  });
});

describe('git 层：headOf', () => {
  it('返回当前 HEAD 且随提交变化', async () => {
    const { repo } = makeRepo();
    const before = await headOf(repo);

    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'second'], repo);

    expect(await headOf(repo)).not.toBe(before);
  });
});

describe('git 层：pushWithRetry', () => {
  it('远端可写且无需重试 → pushed', async () => {
    const { repo, remote } = makeRepo();
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'b'], repo);

    expect(await pushWithRetry(repo)).toBe('pushed');
    expect(run(['log', '-1', '--format=%s'], remote).trim()).toBe('b');
  });

  it('非快进（他人改了别的文件）→ rebase 重试后 pushed', async () => {
    const { repo, remote, root } = makeRepo();
    const other = cloneOf(remote, root, 'other');
    writeFileSync(join(other, 'other.md'), 'o\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'other'], other);
    run(['push'], other);

    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'b'], repo);

    expect(await pushWithRetry(repo)).toBe('pushed');
    expect(run(['log', '-1', '--format=%s'], remote).trim()).toBe('b');
    expect(status(repo)).toBe('');
  });

  it('他人先推了同一文件 → conflict（不自动解冲突）', async () => {
    const { repo, remote, root } = makeRepo();
    const other = cloneOf(remote, root, 'other');
    writeFileSync(join(other, 'a.md'), 'from-other\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'other'], other);
    run(['push'], other);

    writeFileSync(join(repo, 'a.md'), 'from-local\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'local'], repo);
    const saveHead = await headOf(repo);

    expect(await pushWithRetry(repo)).toBe('conflict');

    // 只读复核修复：决策必须核对 rebase 前固定的原提交（preRetryHead），而不是 rebase 中
    // 被改写 / 分离的当前 HEAD——不能只在看到「正在 rebase」时直接宣告 conflict。
    // 远端明确不含原提交时仍是既有 conflict 语义（调用方回滚 + 409）。
    expect(run(['rev-parse', 'main'], repo).trim()).toBe(saveHead);
    expect(run(['rev-parse', 'main'], remote).trim()).not.toBe(saveHead);
    expect(
      ['rebase-merge', 'rebase-apply'].some((name) => existsSync(join(repo, '.git', name))),
    ).toBe(true);
  });

  // 只读复核修复：rebase 停在冲突上时，多 pushurl / 独立 pushRemote 可能已经接受了原提交
  // （首次 push 报错 / 超时，镜像端其实已落盘）。必须用 preRetryHead 继续逐个核对真实 push
  // endpoint：任一明确包含原提交就是 pushed——直接判 conflict 会触发回滚，让本地与远端分叉。
  // 确认后清理半途 rebase，把分支与工作区恢复成原提交（已推送 + 干净，不留冲突标记）。
  it('rebase 冲突但 push 端点已含原提交 → pushed（用 preRetryHead 核对）', async () => {
    const { repo, fetchRemote, pushRemote, root } = makeRepoWithPushUrl();
    writeFileSync(join(repo, 'a.md'), 'from-local\n', 'utf8');
    run(['add', 'a.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    // 原提交其实已被 push 端点接受：从 push 端点的 clone 里把这条提交推过去。
    const pushSide = cloneOf(pushRemote, root, 'push-side');
    run(['fetch', repo, 'main'], pushSide);
    run(['push', 'origin', 'FETCH_HEAD:refs/heads/main'], pushSide);
    expect(run(['rev-parse', 'main'], pushRemote).trim()).toBe(saveHead);

    // fetch 端点上他人先推了同一文件的改动：pull --rebase 必然停在冲突上。
    const other = cloneOf(fetchRemote, root, 'other');
    writeFileSync(join(other, 'a.md'), 'from-other\n', 'utf8');
    run(['add', 'a.md'], other);
    run(['commit', '-m', 'other'], other);
    run(['push'], other);
    expect(run(['rev-parse', 'main'], fetchRemote).trim()).not.toBe(saveHead);

    await withFailingGitCommand('[ \"$1\" = push ]', async () => {
      expect(await pushWithRetry(repo)).toBe('pushed');
    });

    // 判定依据只能来自 push 端点：fetch 端点始终没有原提交。
    expect(run(['rev-parse', 'main'], fetchRemote).trim()).not.toBe(saveHead);
    expect(run(['rev-parse', 'main'], pushRemote).trim()).toBe(saveHead);
    // 半途 rebase 已清理：分支与工作区恢复到原提交，不留下冲突标记。
    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toBe('');
    expect(
      ['rebase-merge', 'rebase-apply'].some((name) => existsSync(join(repo, '.git', name))),
    ).toBe(false);
  });

  // 只读复核修复：rebase 进行中时 `@{push}` 在 detached HEAD 下解析失败——「解析不出目标」是
  // 无法确认，不是「远端没收到」。必须返回 unknown（不回滚、不猜 conflict、不回退 upstream）。
  it('rebase 冲突且 push 目标解析失败 → unknown（不因 rebase 中直接判 conflict）', async () => {
    const { repo, remote, root } = makeRepo();
    const other = cloneOf(remote, root, 'other');
    writeFileSync(join(other, 'a.md'), 'from-other\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'other'], other);
    run(['push'], other);

    writeFileSync(join(repo, 'a.md'), 'from-local\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'local'], repo);
    const saveHead = await headOf(repo);

    // push.default=nothing：首次 push 真实失败，且 `@{push}` 无法解析（没有可确认的目标）。
    run(['config', 'push.default', 'nothing'], repo);
    expect(
      (await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{push}'], repo)).ok,
    ).toBe(false);

    expect(await pushWithRetry(repo)).toBe('unknown');

    // unknown 不做任何本地动作：rebase 仍停在冲突上，原提交仍在本分支，远端不含它。
    expect(run(['rev-parse', 'main'], repo).trim()).toBe(saveHead);
    expect(run(['rev-parse', 'main'], remote).trim()).not.toBe(saveHead);
    expect(
      ['rebase-merge', 'rebase-apply'].some((name) => existsSync(join(repo, '.git', name))),
    ).toBe(true);
  });

  // 阶段 1B 三态语义：远端不可达时无法确认推送是否已被接受，必须返回 unknown，
  // 不能把「不知道」当成 conflict（conflict 会触发本地回滚，可能让两侧分叉）。
  it('远端不可达（push 与 ls-remote 都失败）→ unknown', async () => {
    const { repo, root } = makeRepo();
    run(['remote', 'set-url', 'origin', join(root, 'missing.git')], repo);
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'b'], repo);
    const saveHead = await headOf(repo);

    expect(await pushWithRetry(repo)).toBe('unknown');
    // 无法确认时不做任何本地动作：HEAD 与工作区原样。
    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toBe('');
  });

  // 远端本身可达、但确认查询失败（ls-remote 被拒 / 超时）：同样无法下结论 → unknown。
  // 与下面「远端可达且明确不含本地提交 → conflict」成对，锁住三态的边界。
  it('push 失败且 ls-remote 失败 → unknown（不猜 conflict）', async () => {
    const { repo } = makeRepo();
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    await withFailingGitCommand('[ \"$1\" = push ] || [ \"$1\" = ls-remote ]', async () => {
      expect(await pushWithRetry(repo)).toBe('unknown');
    });

    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toBe('');
  });
  // ITEM-5 评审 R4：push 报错 ≠ 远端没收到（超时/连接中断时远端可能已接受）。
  // 把本地提交先经另一个 clone 推上远端，再让两次 push 都失败：旧实现直接 conflict，
  // 修复后必须在宣告 conflict 前确认远端状态，判为 pushed——回滚反而会让本地与远端分叉。
  it('push 全部失败但远端已包含本地提交 → pushed（远端状态确认）', async () => {
    const { repo, remote, root } = makeRepo();
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    const other = cloneOf(remote, root, 'other');
    run(['fetch', repo, 'main'], other);
    run(['push', 'origin', 'FETCH_HEAD:main'], other);
    expect(run(['rev-parse', 'main'], remote).trim()).toBe(saveHead);

    await withFailingGitCommand('[ "$1" = push ]', async () => {
      expect(await pushWithRetry(repo)).toBe('pushed');
    });

    // 确认步骤只读：HEAD 不动、工作区干净。
    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toBe('');
  });

  // 负向对照：远端可达但确实没收到我们的提交时，确认步骤必须 fail closed 为 conflict。
  it('push 全部失败且远端不含本地提交 → conflict', async () => {
    const { repo, remote } = makeRepo();
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    await withFailingGitCommand('[ "$1" = push ]', async () => {
      expect(await pushWithRetry(repo)).toBe('conflict');
    });

    expect(run(['rev-parse', 'main'], remote).trim()).not.toBe(saveHead);
    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toBe('');
  });

  // 远端 tip 已领先（我们的提交在远端历史里、他人又推了一条），pull --rebase 也失败：
  // fetch 后 HEAD 是 FETCH_HEAD 的祖先 → 仍判 pushed。
  it('远端 tip 领先但包含本地提交，且 pull --rebase 失败 → pushed（祖先判定）', async () => {
    const { repo, remote, root } = makeRepo();
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    const other = cloneOf(remote, root, 'other');
    run(['fetch', repo, 'main'], other);
    run(['reset', '--hard', 'FETCH_HEAD'], other);
    run(['push', 'origin', 'main'], other);
    writeFileSync(join(other, 'later.md'), 'later\n', 'utf8');
    run(['add', 'later.md'], other);
    run(['commit', '-m', 'later'], other);
    run(['push', 'origin', 'main'], other);
    expect(run(['rev-parse', 'main'], remote).trim()).not.toBe(saveHead);

    await withFailingGitCommand('[ "$1" = push ] || [ "$1" = pull ]', async () => {
      expect(await pushWithRetry(repo)).toBe('pushed');
    });

    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toBe('');
  });

  // 独立评审追加：裸 `git push` 的目标由 pushRemote / remote.pushDefault / pushurl /
  // pushInsteadOf 决定，与 `@{upstream}` 的 fetch URL 可以不同。确认必须打 push 端点；
  // 只查 fetch URL 会在提交其实已落地时误报 conflict。
  it('pushurl 与 fetch URL 不同：提交已在 push 端点落地 → pushed，且确认不打 fetch 端点', async () => {
    const { repo, fetchRemote, pushRemote, root } = makeRepoWithPushUrl();
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    // 首次 push 实际由 push 端点接受：从 push 端点的 clone 里把这条提交推过去。
    const other = cloneOf(pushRemote, root, 'other');
    run(['fetch', repo, 'main'], other);
    run(['push', 'origin', 'FETCH_HEAD:refs/heads/main'], other);
    expect(run(['rev-parse', 'main'], pushRemote).trim()).toBe(saveHead);
    expect(run(['rev-parse', 'main'], fetchRemote).trim()).not.toBe(saveHead);

    await withFailingGitCommand('[ "$1" = push ]', async () => {
      expect(await pushWithRetry(repo)).toBe('pushed');
    });

    // fetch 端点始终没有这条提交：证明判定依据来自 push 端点，而不是 fetch URL。
    expect(run(['rev-parse', 'main'], fetchRemote).trim()).not.toBe(saveHead);
    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toBe('');
  });
  // 终审修复：首次 push 可能已被某个 push endpoint 接受（那里只有原提交 A），随后 fetch/upstream
  // 的新提交 B 让 `pull --rebase` 成功把 A 改写成 A'，第二次 push 又失败。只核对 A' 会得到
  // conflict → writeback 回滚，本地与远端永久分叉并反复 409。正确结论是 unknown：原提交已在
  // 远端落定但本地已被 rebase 改写，必须保留本地状态、交人工核对，不得回滚。
  it('pull --rebase 改写 HEAD 后第二次 push 失败且原提交已在 push 端点 → unknown（不 conflict、不 rollback）', async () => {
    const { repo, fetchRemote, pushRemote, root } = makeRepoWithPushUrl();

    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    // 首次 push 实际已被 push 端点接受：从 push 端点的 clone 里把提交 A 推过去。
    const pushSide = cloneOf(pushRemote, root, 'push-side');
    run(['fetch', repo, 'main'], pushSide);
    run(['push', 'origin', 'FETCH_HEAD:refs/heads/main'], pushSide);
    expect(run(['rev-parse', 'main'], pushRemote).trim()).toBe(saveHead);

    // fetch/upstream 端另有他人提交 B（改的是别的文件）：pull --rebase 会把 A 成功改写成 A'。
    const other = cloneOf(fetchRemote, root, 'other');
    writeFileSync(join(other, 'other.md'), 'o\n', 'utf8');
    run(['add', 'other.md'], other);
    run(['commit', '-m', 'other'], other);
    run(['push'], other);
    expect(run(['rev-parse', 'main'], fetchRemote).trim()).not.toBe(saveHead);

    // 前提自检：核对的是 push 端点（@{push} → origin/main，其 push URL 是独立的 pushRemote）。
    const pushRef = await git(
      ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{push}'],
      repo,
    );
    expect(pushRef.stdout.trim()).toBe('origin/main');
    const pushUrls = (await git(['remote', 'get-url', '--all', '--push', 'origin'], repo)).stdout
      .trim()
      .split('\n');
    expect(pushUrls).toEqual([pushRemote]);

    // 两次 push 都真实失败；中间的 pull --rebase 成功（A → A'）。
    await withFailingGitCommand('[ "$1" = push ]', async () => {
      expect(await pushWithRetry(repo)).toBe('unknown');
    });

    // 远端 push 端点仍只有原提交 A：证明「原提交已落定、当前 HEAD 未落定」的前提成立。
    expect(run(['rev-parse', 'main'], pushRemote).trim()).toBe(saveHead);
    // 本地保留 rebase 后的状态：HEAD 是新提交 A'，分支没被 reset 回 A，工作区干净。
    const rebasedHead = await headOf(repo);
    expect(rebasedHead).not.toBe(saveHead);
    expect(run(['rev-parse', 'main'], repo).trim()).toBe(rebasedHead);
    // A' 的父提交就是 pull 下来的 origin/main（B），证明没有 reset 回 preRetryHead。
    expect(run(['rev-parse', 'HEAD^'], repo).trim()).toBe(
      run(['rev-parse', 'origin/main'], repo).trim(),
    );
    expect(run(['log', '-1', '--format=%s'], repo).trim()).toBe('save');
    expect(status(repo)).toBe('');
    expect(
      ['rebase-merge', 'rebase-apply'].some((name) => existsSync(join(repo, '.git', name))),
    ).toBe(false);
  });

  // 独立评审追加：`@{push}` 的远端名解析必须独立于 `@{upstream}`。fetch/upstream 仍是 origin，
  // 但 push 走 mirror（gitrevisions 里三角形工作流的写法：pushRemote + push.default=current；
  // simple 默认在「push 远端 ≠ upstream 远端」时解析不出 `@{push}`）。只按 `@{upstream}` 解析
  // 会去查没有这条提交的 origin 并误报 conflict；按 `@{push}` 解析才能在 mirror 上确认落地。
  it('push 远端与 upstream 远端不同（branch.<name>.pushRemote）：提交已在 mirror 落地 → pushed', async () => {
    const { repo, remote, root } = makeRepo();
    const mirror = join(root, 'mirror.git');
    execFileSync('git', ['init', '--bare', '-b', 'main', mirror], { encoding: 'utf8' });
    run(['remote', 'add', 'mirror', mirror], repo);
    run(['config', 'branch.main.pushRemote', 'mirror'], repo);
    run(['config', 'push.default', 'current'], repo);

    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    // 首次 push 实际由 mirror 接受：把这条提交直接推给 mirror（并 fetch 一次，确保
    // `refs/remotes/mirror/main` 存在——git 解析 `@{push}` 需要这个跟踪引用）。
    run(['push', 'mirror', 'main'], repo);
    run(['fetch', 'mirror'], repo);
    expect(run(['rev-parse', 'main'], mirror).trim()).toBe(saveHead);
    expect(run(['rev-parse', 'main'], remote).trim()).not.toBe(saveHead);

    // 前提自检：git 解析出的 push 目标确实是 mirror/main，而不是 upstream 的 origin/main。
    const pushRef = await git(
      ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{push}'],
      repo,
    );
    expect(pushRef.stdout.trim()).toBe('mirror/main');

    await withFailingGitCommand('[ "$1" = push ]', async () => {
      expect(await pushWithRetry(repo)).toBe('pushed');
    });

    // origin（fetch / upstream）始终没有这条提交：判 pushed 只能来自 mirror 端的确认。
    expect(run(['rev-parse', 'main'], remote).trim()).not.toBe(saveHead);
    // 确认步骤只读：HEAD 不动、工作区干净。
    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toBe('');
  });

  // 评审 R4 补充（后续收紧）：`@{push}` 解析失败（真实 git 行为：push.default=nothing 让
  // `git rev-parse @{push}` 报 "push has no destination"）时，本次裸 `git push` 根本没有有效
  // 目标。upstream 远端恰好含本地提交不能用来兜底：branch.pushRemote / remote.pushDefault
  // 与 upstream 不同的组合里会核对错远端。最保守正确的结论是 unknown——不得回滚、不得猜。
  it('@{push} 解析失败（push.default=nothing）→ unknown（不回退 upstream 猜测）', async () => {
    const { repo, remote, root } = makeRepo();
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    const other = cloneOf(remote, root, 'other');
    run(['fetch', repo, 'main'], other);
    run(['push', 'origin', 'FETCH_HEAD:main'], other);
    expect(run(['rev-parse', 'main'], remote).trim()).toBe(saveHead);

    // 只让 @{push} 失效：@{upstream} 仍解析到 origin/main（且远端确实已含本次提交）。
    run(['config', 'push.default', 'nothing'], repo);
    expect(
      (await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{push}'], repo)).ok,
    ).toBe(false);
    expect(
      (
        await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], repo)
      ).stdout.trim(),
    ).toBe('origin/main');

    // push.default=nothing 让两次 push 都真实失败，不需要 shim；没有可解析的 push 目标时
    // 无法确认该查哪个远端 → 必须 unknown，不能按 upstream 猜测（更不得回滚本地提交）。
    expect(await pushWithRetry(repo)).toBe('unknown');

    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toBe('');
  });

  // 独立评审追加：一个远端可配置多个 pushurl（多镜像）。`remote get-url --push` 只返回第一个，
  // 只核对第一个会把「第二个镜像已接受」误报成 conflict 并触发回滚。
  // 必须核对全部 push endpoint：任一明确含本地 HEAD 就是 pushed。
  it('多 pushurl：第二个 push 端点已含本地提交、第一个不含 → pushed（核对全部 endpoint）', async () => {
    const { repo, root } = makeRepo();
    const pushOne = join(root, 'push-one.git');
    const pushTwo = join(root, 'push-two.git');
    execFileSync('git', ['init', '--bare', '-b', 'main', pushOne], { encoding: 'utf8' });
    execFileSync('git', ['init', '--bare', '-b', 'main', pushTwo], { encoding: 'utf8' });
    run(['push', pushOne, 'main'], repo);
    run(['remote', 'set-url', '--add', '--push', 'origin', pushOne], repo);
    run(['remote', 'set-url', '--add', '--push', 'origin', pushTwo], repo);

    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    // 这次提交实际已被第二个镜像接受；第一个镜像仍停在初始提交。
    run(['push', pushTwo, 'main'], repo);
    expect(run(['rev-parse', 'main'], pushOne).trim()).not.toBe(saveHead);
    expect(run(['rev-parse', 'main'], pushTwo).trim()).toBe(saveHead);

    // 前提自检：git 确实会给出两个 push endpoint，且顺序为 pushOne → pushTwo。
    const urls = (await git(['remote', 'get-url', '--all', '--push', 'origin'], repo)).stdout
      .trim()
      .split('\n');
    expect(urls).toEqual([pushOne, pushTwo]);

    await withFailingGitCommand('[ "$1" = push ]', async () => {
      expect(await pushWithRetry(repo)).toBe('pushed');
    });

    // 确认步骤只读：HEAD 不动、工作区干净。
    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toBe('');
  });

  // get-url 自身失败时，无法知道 push 真正打到哪个 endpoint：不按远端名猜测 → unknown。
  // 这条与上面成对，锁住「确认查询失败不是 conflict」。
  it('push endpoint 解析失败（remote get-url 失败）→ unknown（不按远端名猜测）', async () => {
    const { repo, root } = makeRepo();
    run(['remote', 'set-url', 'origin', join(root, 'missing.git')], repo);
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    await withFailingGitCommand(
      '[ "$1" = remote ] && [ "$2" = get-url ]',
      async () => {
        expect(await pushWithRetry(repo)).toBe('unknown');
      },
    );

    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toBe('');
  });
});

// 首次 push 失败后若工作区/暂存区不干净，不允许再跑 git pull --rebase：
// rebase 在脏状态下要么直接失败，要么（rebase.autostash=true 时）改写调用方的暂存状态。
// 打开 autostash 是为了让「不再 rebase」可被观测：旧实现会在这种仓库上照常 rebase 并推送成功。
async function nonFastForwardDirtyRepo(
  makeDirty: (repo: string) => void,
): Promise<{ repo: string; remote: string; head: string }> {
  const { repo, remote, root } = makeRepo();
  const other = cloneOf(remote, root, 'other');
  writeFileSync(join(other, 'other.md'), 'o\n', 'utf8');
  run(['add', '.'], other);
  run(['commit', '-m', 'other'], other);
  run(['push'], other);

  run(['config', 'rebase.autostash', 'true'], repo);
  writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
  run(['add', 'b.md'], repo);
  run(['commit', '-m', 'b'], repo);
  makeDirty(repo);

  return { repo, remote, head: await headOf(repo) };
}

describe('git 层：pushWithRetry 在脏状态下 fail closed（不 rebase）', () => {
  it('非快进 + 无关 staged 改动 → conflict，staged 状态与本地提交原样保留', async () => {
    const { repo, remote, head } = await nonFastForwardDirtyRepo((dir) => {
      writeFileSync(join(dir, 'notes.txt'), 'staged\n', 'utf8');
      run(['add', 'notes.txt'], dir);
    });

    expect(await pushWithRetry(repo)).toBe('conflict');

    expect(await headOf(repo)).toBe(head);
    expect(status(repo)).toContain('A  notes.txt');
    // 不 rebase（确认步骤可能只读 fetch，但不移动 HEAD / 不改写工作区）；断言远端裸仓库本身。
    expect(run(['log', '-1', '--format=%s'], remote).trim()).toBe('other');
    expect(run(['stash', 'list'], repo).trim()).toBe('');
    expect(existsSync(join(repo, '.git', 'rebase-merge'))).toBe(false);
  });

  it('非快进 + 未 staged 跟踪改动 / 未跟踪文件 → conflict，不 rebase/autostash', async () => {
    const { repo, head } = await nonFastForwardDirtyRepo((dir) => {
      writeFileSync(join(dir, 'a.md'), 'uncommitted\n', 'utf8');
      writeFileSync(join(dir, 'scratch.txt'), 'untracked\n', 'utf8');
    });

    expect(await pushWithRetry(repo)).toBe('conflict');

    expect(await headOf(repo)).toBe(head);
    expect(status(repo)).toContain(' M a.md');
    expect(status(repo)).toContain('?? scratch.txt');
    expect(run(['stash', 'list'], repo).trim()).toBe('');
    expect(existsSync(join(repo, '.git', 'rebase-merge'))).toBe(false);
  });
});

// R4 补充：脏仓库的首次 push 失败也可能是「远端其实已接受」。脏状态下仍不执行 pull --rebase，
// 但宣告 conflict 前同样要先做只读远端确认，否则回滚会让本地与远端分叉。
describe('git 层：pushWithRetry 在脏状态下先确认远端（R4）', () => {
  it('脏仓库 + 远端已包含本地提交（首次 push 实际已被接受）→ pushed，staged 与工作区原样', async () => {
    const { repo, remote, root } = makeRepo();
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);

    const other = cloneOf(remote, root, 'other');
    run(['fetch', repo, 'main'], other);
    run(['push', 'origin', 'FETCH_HEAD:main'], other);
    expect(run(['rev-parse', 'main'], remote).trim()).toBe(saveHead);

    // R1 的 commit --only 会留下无关 staged 条目：仓库因此是脏的。
    writeFileSync(join(repo, 'notes.txt'), 'staged before save\n', 'utf8');
    run(['add', 'notes.txt'], repo);

    await withFailingGitCommand('[ "$1" = push ]', async () => {
      expect(await pushWithRetry(repo)).toBe('pushed');
    });

    // 确认只读且绝不 pull --rebase：HEAD、staged 条目与文件内容原样。
    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toContain('A  notes.txt');
    expect(readFileSync(join(repo, 'notes.txt'), 'utf8')).toBe('staged before save\n');
    expect(run(['stash', 'list'], repo).trim()).toBe('');
    expect(
      ['rebase-merge', 'rebase-apply'].some((name) => existsSync(join(repo, '.git', name))),
    ).toBe(false);
  });

  it('脏仓库 + 远端不含本地提交，push 失败 → conflict，staged 与本地提交原样保留', async () => {
    const { repo, remote } = makeRepo();
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);
    writeFileSync(join(repo, 'notes.txt'), 'staged\n', 'utf8');
    run(['add', 'notes.txt'], repo);

    await withFailingGitCommand('[ "$1" = push ]', async () => {
      expect(await pushWithRetry(repo)).toBe('conflict');
    });

    expect(run(['rev-parse', 'main'], remote).trim()).not.toBe(saveHead);
    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toContain('A  notes.txt');
    expect(run(['stash', 'list'], repo).trim()).toBe('');
  });

  it('脏仓库 + 远端不可达（确认无法进行）→ unknown，staged 与本地提交原样保留', async () => {
    const { repo, root } = makeRepo();
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save'], repo);
    const saveHead = await headOf(repo);
    writeFileSync(join(repo, 'notes.txt'), 'staged\n', 'utf8');
    run(['add', 'notes.txt'], repo);
    run(['remote', 'set-url', 'origin', join(root, 'missing.git')], repo);

    expect(await pushWithRetry(repo)).toBe('unknown');

    expect(await headOf(repo)).toBe(saveHead);
    expect(status(repo)).toContain('A  notes.txt');
    expect(run(['stash', 'list'], repo).trim()).toBe('');
    expect(
      ['rebase-merge', 'rebase-apply'].some((name) => existsSync(join(repo, '.git', name))),
    ).toBe(false);
  });
});

describe('git 层：rollback', () => {
  it('新建的文件：HEAD 回到 preHead、文件被删除、工作区干净', async () => {
    const { repo } = makeRepo();
    const preHead = await headOf(repo);
    const index = await snapshotIndex(repo);
    const path = join(repo, 'new.md');

    writeFileSync(path, 'new\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'create'], repo);

    await rollback(repo, preHead, [{ path, previous: null }], index);

    expect(await headOf(repo)).toBe(preHead);
    expect(existsSync(path)).toBe(false);
    expect(status(repo)).toBe('');
  });

  it('既有文件：内容还原为快照、HEAD 回退、工作区干净', async () => {
    const { repo } = makeRepo();
    const preHead = await headOf(repo);
    const index = await snapshotIndex(repo);
    const path = join(repo, 'a.md');

    writeFileSync(path, 'changed\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'update'], repo);

    await rollback(repo, preHead, [{ path, previous: 'a\n' }], index);

    expect(await headOf(repo)).toBe(preHead);
    expect(readFileSync(path, 'utf8')).toBe('a\n');
    expect(status(repo)).toBe('');
  });

  it('rebase 冲突中断后仍能回滚', async () => {
    const { repo, remote, root } = makeRepo();
    const other = cloneOf(remote, root, 'other');
    writeFileSync(join(other, 'a.md'), 'from-other\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'other'], other);
    run(['push'], other);

    const preHead = await headOf(repo);
    const index = await snapshotIndex(repo);
    const path = join(repo, 'a.md');
    writeFileSync(path, 'from-local\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'local'], repo);

    expect(await pushWithRetry(repo)).toBe('conflict');
    await rollback(repo, preHead, [{ path, previous: 'a\n' }], index);

    expect(await headOf(repo)).toBe(preHead);
    expect(readFileSync(path, 'utf8')).toBe('a\n');
    expect(status(repo)).toBe('');
  });

  // 只读复核修复：pull --rebase 的 worktree 操作会把「变空」的目录整段清掉（例如重放
  // 「删除目录里最后一个被跟踪图片」时），而文件还原发生在 reset --mixed 之后、目录可能
  // 已不存在。rollback 必须先按需重建父目录，否则明确的 conflict 会在回滚阶段变成
  // rollback_failed，已跟踪 stale 图片 / 目标文件永久丢失。
  it('还原计划里的父目录已被 rebase 清掉 → 重建目录并写回内容', async () => {
    const { repo } = makeRepo();
    const image = join(repo, 'public', 'images', 'stale.png');
    mkdirSync(dirname(image), { recursive: true });
    writeFileSync(image, 'old image\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'add image'], repo);
    const preHead = await headOf(repo);
    const index = await snapshotIndex(repo);

    // 模拟 rebase 重放删除后目录被 prune：Git 不跟踪目录，整个 public/ 都可能消失。
    rmSync(join(repo, 'public'), { recursive: true, force: true });
    expect(existsSync(join(repo, 'public'))).toBe(false);

    await rollback(repo, preHead, [{ path: image, previous: 'old image\n' }], index);

    expect(existsSync(image)).toBe(true);
    expect(readFileSync(image, 'utf8')).toBe('old image\n');
    expect(status(repo)).toBe('');
  });

  it('目标文件还原抛错时，index 快照仍会被放回（try/finally）', async () => {
    const { repo } = makeRepo();
    writeFileSync(join(repo, 'notes.txt'), 'staged\n', 'utf8');
    run(['add', 'notes.txt'], repo);
    const preHead = await headOf(repo);
    const index = await snapshotIndex(repo);
    expect(run(['diff', '--cached', '--name-status'], repo).trim()).toBe('A\tnotes.txt');

    // reset --mixed 会先清掉 staged 状态；随后文件还原抛错：父路径是普通文件，重建目录
    // 以 EEXIST 失败（父目录缺失本身不再算错误——rollback 会按需重建，见下一条回归）。
    const blocker = join(repo, 'missing-dir');
    writeFileSync(blocker, 'not a directory\n', 'utf8');
    await expect(
      rollback(repo, preHead, [{ path: join(blocker, 'blocked.md'), previous: 'x\n' }], index),
    ).rejects.toThrow();

    expect(run(['diff', '--cached', '--name-status'], repo).trim()).toBe('A\tnotes.txt');
    expect(existsSync(`${index.path}.lock`)).toBe(false);
  });

  it('没有进行中的 rebase 时 abortRebase 不抛异常', async () => {
    const { repo } = makeRepo();
    await expect(abortRebase(repo)).resolves.toBeUndefined();
  });

  it('还原保存前的 index：无关的 staged 增 / 改 / 删都保持 staged', async () => {
    const { repo } = makeRepo();
    writeFileSync(join(repo, 'c.md'), 'c\n', 'utf8');
    run(['add', '--', 'c.md'], repo);
    run(['commit', '-m', 'add c'], repo);

    writeFileSync(join(repo, 'a.md'), 'staged change\n', 'utf8');
    run(['add', '--', 'a.md'], repo);
    rmSync(join(repo, 'c.md'));
    run(['add', '--', 'c.md'], repo);
    writeFileSync(join(repo, 'd.md'), 'staged add\n', 'utf8');
    run(['add', '--', 'd.md'], repo);

    const preHead = await headOf(repo);
    const index = await snapshotIndex(repo);

    const path = join(repo, 'e.md');
    writeFileSync(path, 'new\n', 'utf8');
    run(['add', '--', 'e.md'], repo);
    run(['commit', '--only', '-m', 'create e', '--', 'e.md'], repo);

    await rollback(repo, preHead, [{ path, previous: null }], index);

    expect(await headOf(repo)).toBe(preHead);
    expect(existsSync(path)).toBe(false);
    expect(run(['diff', '--cached', '--name-status'], repo).trim().split('\n').sort()).toEqual([
      'A\td.md',
      'D\tc.md',
      'M\ta.md',
    ]);
    expect(run(['diff', '--name-only'], repo).trim()).toBe('');
    expect(run(['show', ':a.md'], repo)).toBe('staged change\n');
    expect(run(['show', ':d.md'], repo)).toBe('staged add\n');
  });

  it('reset --mixed 失败：抛错而不是假装回滚成功，index 快照与文件还原仍执行', async () => {
    const { repo } = makeRepo();
    const preHead = await headOf(repo);

    const path = join(repo, 'b.md');
    writeFileSync(path, 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    run(['commit', '-m', 'save b'], repo);
    const saveHead = await headOf(repo);
    expect(saveHead).not.toBe(preHead);

    // 保存前调用方已有的无关 staged 改动（不属于 save commit）。
    writeFileSync(join(repo, 'notes.txt'), 'staged\n', 'utf8');
    run(['add', 'notes.txt'], repo);
    const index = await snapshotIndex(repo);

    await withFailingGitCommand('[ "$1" = reset ] && [ "$2" = --mixed ]', async () => {
      await expect(rollback(repo, preHead, [{ path, previous: null }], index)).rejects.toThrow(
        /reset --mixed/,
      );
    });

    // reset 失败已明确上报：HEAD 仍在 save commit，而不是静默“成功”。
    expect(await headOf(repo)).toBe(saveHead);
    // finally 路径里 index 快照照常放回（notes.txt 仍 staged），文件还原也照常尝试。
    expect(run(['show', ':notes.txt'], repo)).toBe('staged\n');
    expect(run(['diff', '--cached', '--name-status'], repo).trim()).toBe('A\tnotes.txt');
    expect(existsSync(path)).toBe(false);
    expect(existsSync(`${index.path}.lock`)).toBe(false);
  });

  it('rebase 无法 abort：抛错、不盲目 reset；index 快照与文件还原仍处理', async () => {
    const { repo, remote, root } = makeRepo();
    const other = cloneOf(remote, root, 'other');
    writeFileSync(join(other, 'a.md'), 'from-other\n', 'utf8');
    run(['add', '.'], other);
    run(['commit', '-m', 'other'], other);
    run(['push'], other);

    const preHead = await headOf(repo);
    const index = await snapshotIndex(repo);
    const path = join(repo, 'a.md');
    writeFileSync(path, 'from-local\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'local'], repo);

    expect(await pushWithRetry(repo)).toBe('conflict');
    const conflictHead = await headOf(repo);
    expect(
      ['rebase-merge', 'rebase-apply'].some((name) => existsSync(join(repo, '.git', name))),
    ).toBe(true);

    await withFailingGitCommand('[ "$1" = rebase ] && [ "$2" = --abort ]', async () => {
      await expect(rollback(repo, preHead, [{ path, previous: 'a\n' }], index)).rejects.toThrow(
        /abort/,
      );
    });

    // abort 失败意味着 rebase 状态未知：不继续移动 HEAD，错误原样上报。
    expect(await headOf(repo)).toBe(conflictHead);
    // index 快照与文件还原仍是 best effort，且没有残留自己创建的锁。
    expect([...readFileSync(index.path)]).toEqual([...(index.bytes ?? [])]);
    expect(readFileSync(path, 'utf8')).toBe('a\n');
    expect(existsSync(`${index.path}.lock`)).toBe(false);
  });
});

// Git 写 index 的协议：独占创建 index.lock → 写入 → rename 覆盖 index。
// 直接 writeFileSync 会让并发 Git 读者看到半截 index；别人持有锁时也必须 fail closed。
describe('git 层：restoreIndex 的锁协议', () => {
  it('正常恢复：写回快照字节，且不遗留 index.lock', async () => {
    const { repo } = makeRepo();
    const index = await snapshotIndex(repo);

    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    expect([...readFileSync(index.path)]).not.toEqual([...(index.bytes ?? [])]);

    restoreIndex(index);

    expect([...readFileSync(index.path)]).toEqual([...(index.bytes ?? [])]);
    expect(existsSync(`${index.path}.lock`)).toBe(false);
    expect(run(['ls-files', '--', 'b.md'], repo).trim()).toBe('');
  });

  it('index.lock 已存在（并发 Git 进程）→ 拒绝覆盖 index，也不动别人的锁', async () => {
    const { repo } = makeRepo();
    const index = await snapshotIndex(repo);
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    const current = [...readFileSync(index.path)];
    writeFileSync(`${index.path}.lock`, 'other git process\n', 'utf8');

    expect(() => restoreIndex(index)).toThrow();

    expect([...readFileSync(index.path)]).toEqual(current);
    expect(readFileSync(`${index.path}.lock`, 'utf8')).toBe('other git process\n');
  });

  it('快照时 index 不存在：无锁冲突才删除 index；有锁时拒绝删除', async () => {
    const { repo } = makeRepo();
    const index = await snapshotIndex(repo);
    const absent = { ...index, bytes: null };

    restoreIndex(absent);
    expect(existsSync(index.path)).toBe(false);

    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    writeFileSync(`${index.path}.lock`, 'other git process\n', 'utf8');

    expect(() => restoreIndex(absent)).toThrow();
    expect(existsSync(index.path)).toBe(true);
    expect(readFileSync(`${index.path}.lock`, 'utf8')).toBe('other git process\n');
  });

  it('closeSync 失败：index.lock 仍被清理，且不覆盖 close 的原始错误', async () => {
    const { repo } = makeRepo();
    const index = await snapshotIndex(repo);
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    const current = [...readFileSync(index.path)];

    vi.mocked(closeSync).mockImplementationOnce(() => {
      throw new Error('shim: closeSync failed');
    });

    expect(() => restoreIndex(index)).toThrow(/closeSync failed/);

    // close 失败发生在 rename 之前：真实 index 未被改名覆盖，自己创建的锁被清掉。
    expect([...readFileSync(index.path)]).toEqual(current);
    expect(existsSync(`${index.path}.lock`)).toBe(false);
  });

  it('writeSync 失败：抛原始错误，index 未被覆盖且不遗留 index.lock', async () => {
    const { repo } = makeRepo();
    const index = await snapshotIndex(repo);
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    const current = [...readFileSync(index.path)];

    vi.mocked(writeSync).mockImplementationOnce(() => {
      throw new Error('shim: writeSync failed');
    });

    expect(() => restoreIndex(index)).toThrow(/writeSync failed/);

    // 失败发生在 rename 之前：真实 index 未被覆盖，自己创建的锁被清掉。
    expect([...readFileSync(index.path)]).toEqual(current);
    expect(existsSync(`${index.path}.lock`)).toBe(false);
  });

  it('fsyncSync 失败：抛原始错误，index 未被覆盖且不遗留 index.lock', async () => {
    const { repo } = makeRepo();
    const index = await snapshotIndex(repo);
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    const current = [...readFileSync(index.path)];

    vi.mocked(fsyncSync).mockImplementationOnce(() => {
      throw new Error('shim: fsyncSync failed');
    });

    expect(() => restoreIndex(index)).toThrow(/fsyncSync failed/);

    expect([...readFileSync(index.path)]).toEqual(current);
    expect(existsSync(`${index.path}.lock`)).toBe(false);
  });

  it('renameSync 失败：抛 rename 原始错误，清理失败也不掩盖它', async () => {
    const { repo } = makeRepo();
    const index = await snapshotIndex(repo);
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', 'b.md'], repo);
    const current = [...readFileSync(index.path)];

    vi.mocked(renameSync).mockImplementationOnce(() => {
      throw new Error('shim: renameSync failed');
    });

    expect(() => restoreIndex(index)).toThrow(/renameSync failed/);

    // rename 失败：真实 index 未被覆盖，自己创建的锁仍应被清掉。
    expect([...readFileSync(index.path)]).toEqual(current);
    expect(existsSync(`${index.path}.lock`)).toBe(false);

    // 清理也失败时（例如锁文件删不掉），上报的必须仍是 rename 的原始错误，而不是清理错误。
    vi.mocked(renameSync).mockImplementationOnce(() => {
      throw new Error('shim: renameSync failed again');
    });
    vi.mocked(rmSync).mockImplementationOnce(() => {
      throw new Error('shim: rmSync failed');
    });

    expect(() => restoreIndex(index)).toThrow(/renameSync failed again/);
    expect(existsSync(`${index.path}.lock`)).toBe(true);
  });
});

// 阶段 1B：写回层用只读的跟踪检查区分「已跟踪的 stale 图片」（进删除提交 / 还原计划）
// 与「未跟踪的孤儿图」（只删除，不进 git add）。检查必须明确回答，不能靠猜测。
describe('git 层：isTracked', () => {
  it('已跟踪文件 → true；未跟踪文件 → false', async () => {
    const { repo } = makeRepo();
    writeFileSync(join(repo, 'untracked.png'), 'x\n', 'utf8');

    expect(await isTracked(repo, 'a.md')).toBe(true);
    expect(await isTracked(repo, 'untracked.png')).toBe(false);
  });

  it('仓库不可用（无法回答）→ 抛错，而不是猜成未跟踪', async () => {
    const { repo } = makeRepo();
    rmSync(join(repo, '.git'), { recursive: true, force: true });

    await expect(isTracked(repo, 'a.md')).rejects.toThrow();
  });
});
