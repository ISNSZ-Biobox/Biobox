import { execFile } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';

export interface GitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

export type RestorePlan = { path: string; previous: string | Uint8Array | null }[];

const TIMEOUT_MS = 30_000;

function childEnv(): NodeJS.ProcessEnv {
  return { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'echo', LC_ALL: 'C' };
}

export function git(args: string[], cwd: string): Promise<GitResult> {
  return new Promise((resolve) => {
    execFile('git', args, { cwd, env: childEnv(), timeout: TIMEOUT_MS }, (error, stdout, stderr) => {
      resolve({ ok: error === null, stdout, stderr });
    });
  });
}

export async function headOf(cwd: string): Promise<string> {
  const result = await git(['rev-parse', 'HEAD'], cwd);
  return result.stdout.trim();
}

export async function abortRebase(cwd: string): Promise<void> {
  await git(['rebase', '--abort'], cwd);
}

export async function pushWithRetry(cwd: string): Promise<'pushed' | 'conflict'> {
  if ((await git(['push'], cwd)).ok) return 'pushed';
  if (!(await git(['pull', '--rebase'], cwd)).ok) return 'conflict';
  return (await git(['push'], cwd)).ok ? 'pushed' : 'conflict';
}

export async function rollback(cwd: string, toHead: string, restore: RestorePlan): Promise<void> {
  await abortRebase(cwd);
  await git(['reset', '--mixed', toHead], cwd);

  for (const file of restore) {
    if (file.previous === null) rmSync(file.path, { force: true });
    else writeFileSync(file.path, file.previous);
  }
}
