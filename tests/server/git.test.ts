import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { abortRebase, git, headOf, pushWithRetry, rollback } from '../../src/server/git.ts';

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

const status = (repo: string): string => run(['status', '--porcelain'], repo);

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

    expect(await pushWithRetry(repo)).toBe('conflict');
  });

  it('远端不可达 → conflict', async () => {
    const { repo, root } = makeRepo();
    run(['remote', 'set-url', 'origin', join(root, 'missing.git')], repo);
    writeFileSync(join(repo, 'b.md'), 'b\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'b'], repo);

    expect(await pushWithRetry(repo)).toBe('conflict');
  });
});

describe('git 层：rollback', () => {
  it('新建的文件：HEAD 回到 preHead、文件被删除、工作区干净', async () => {
    const { repo } = makeRepo();
    const preHead = await headOf(repo);
    const path = join(repo, 'new.md');

    writeFileSync(path, 'new\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'create'], repo);

    await rollback(repo, preHead, [{ path, previous: null }]);

    expect(await headOf(repo)).toBe(preHead);
    expect(existsSync(path)).toBe(false);
    expect(status(repo)).toBe('');
  });

  it('既有文件：内容还原为快照、HEAD 回退、工作区干净', async () => {
    const { repo } = makeRepo();
    const preHead = await headOf(repo);
    const path = join(repo, 'a.md');

    writeFileSync(path, 'changed\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'update'], repo);

    await rollback(repo, preHead, [{ path, previous: 'a\n' }]);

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
    const path = join(repo, 'a.md');
    writeFileSync(path, 'from-local\n', 'utf8');
    run(['add', '.'], repo);
    run(['commit', '-m', 'local'], repo);

    expect(await pushWithRetry(repo)).toBe('conflict');
    await rollback(repo, preHead, [{ path, previous: 'a\n' }]);

    expect(await headOf(repo)).toBe(preHead);
    expect(readFileSync(path, 'utf8')).toBe('a\n');
    expect(status(repo)).toBe('');
  });

  it('没有进行中的 rebase 时 abortRebase 不抛异常', async () => {
    const { repo } = makeRepo();
    await expect(abortRebase(repo)).resolves.toBeUndefined();
  });
});
