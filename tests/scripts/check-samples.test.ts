import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIXTURE_TAXONOMY, makeFixtureWorld, realEntryFile } from '../fixtures/content.ts';

// F-06 边界：不修改 scripts/check-samples.ts 的生产语义（不在本任务内退役/改造它）。
// 这里从外部进程钉住它的退役条件：
//   - 内容只有 sample-*.md 或完全为空 → exit 0，空白系统不被阻断；
//   - content/ 一旦出现非 sample- 条目 → exit 1，并明确要求「真实内容入库前必须先退役本脚本」。
// 真实内容流程若要落地，必须先完成这次退役/改造，否则 check:samples 会一直红。

const SCRIPT = join(process.cwd(), 'scripts/check-samples.ts');

interface RunResult {
  status: number;
  stdout: string;
  stderr: string;
}

function runCheckSamples(cwd: string): RunResult {
  try {
    // stdio 显式声明：execFileSync 默认会把子进程失败时的 stderr 再打印一遍，污染测试输出。
    const stdout = execFileSync(process.execPath, [SCRIPT], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (error) {
    const failure = error as { status?: number; stdout?: string; stderr?: string };
    return {
      status: failure.status ?? -1,
      stdout: failure.stdout ?? '',
      stderr: failure.stderr ?? '',
    };
  }
}

describe('check-samples 退役条件（只验证行为，不修改脚本）', () => {
  it('样例-only 的 fixture 内容 → exit 0', () => {
    const result = runCheckSamples(makeFixtureWorld().root);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('内容校验通过');
    expect(result.stdout).toContain('样例 5 条');
  });

  it('content/ 存在但没有任何条目 → exit 0，空白系统暂不被它阻断', () => {
    const result = runCheckSamples(makeFixtureWorld({}).root);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('0 条');
  });

  it('出现非 sample- 条目 → exit 1，并提示真实内容入库前必须先退役脚本', () => {
    const world = makeFixtureWorld({
      'taxonomy.json': FIXTURE_TAXONOMY,
      'case/real-entry.md': realEntryFile('case', 'real-entry'),
    });

    const result = runCheckSamples(world.root);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('不是样例文件');
    expect(result.stderr).toContain('真实内容入库前必须先退役本脚本');
  });
});
