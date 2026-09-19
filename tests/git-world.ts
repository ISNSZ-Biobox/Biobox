import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashToken } from '../src/server/auth.ts';

const TAXONOMY = readFileSync('content/taxonomy.json', 'utf8');
const KINDS = ['molecule', 'concept', 'case', 'resource', 'help'];

export const TEST_TOKEN = 'test-session-token';

export function runGit(args: string[], cwd: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

export interface World {
  repo: string;
  contentRoot: string;
  imagesRoot: string;
  head: () => string;
  commits: () => number;
  dirty: () => string;
}

export function makeWorld(): World & { restore: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'biobox-world-'));
  const remote = join(root, 'remote.git');
  const repo = join(root, 'repo');

  execFileSync('git', ['init', '--bare', '-b', 'main', remote], { encoding: 'utf8' });
  mkdirSync(repo);
  runGit(['init', '-b', 'main'], repo);
  runGit(['config', 'user.email', 'tester@example.com'], repo);
  runGit(['config', 'user.name', 'tester'], repo);
  runGit(['config', 'commit.gpgsign', 'false'], repo);

  const contentRoot = join(repo, 'content');
  const imagesRoot = join(repo, 'public', 'images');
  for (const kind of KINDS) mkdirSync(join(contentRoot, kind), { recursive: true });
  mkdirSync(imagesRoot, { recursive: true });
  mkdirSync(join(repo, 'data'), { recursive: true });
  writeFileSync(join(repo, '.gitignore'), 'data/\n', 'utf8');
  writeFileSync(join(contentRoot, 'taxonomy.json'), TAXONOMY, 'utf8');
  writeFileSync(
    join(repo, 'data', 'sessions.json'),
    JSON.stringify([
      {
        tokenHash: hashToken(TEST_TOKEN),
        username: 'alice',
        createdAt: '2026-09-18T00:00:00.000Z',
        expiresAt: '2099-01-01T00:00:00.000Z',
      },
    ]),
    'utf8',
  );

  runGit(['add', '.'], repo);
  runGit(['commit', '-m', 'init'], repo);
  runGit(['remote', 'add', 'origin', remote], repo);
  runGit(['push', '-u', 'origin', 'main'], repo);

  const original = process.cwd();
  process.chdir(repo);

  return {
    repo,
    contentRoot,
    imagesRoot,
    head: () => runGit(['rev-parse', 'HEAD'], repo).trim(),
    commits: () => Number(runGit(['rev-list', '--count', 'HEAD'], repo).trim()),
    dirty: () => runGit(['status', '--porcelain'], repo),
    restore: () => process.chdir(original),
  };
}
