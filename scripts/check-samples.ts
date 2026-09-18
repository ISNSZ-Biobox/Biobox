import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadRepository } from '../src/content-engine/load.ts';
import { KINDS } from '../src/content-engine/types.ts';

const CONTENT_DIR = 'content';
const failures: string[] = [];

function checkContentDirectories(): void {
  for (const kind of KINDS) {
    const directory = join(CONTENT_DIR, kind);
    if (!existsSync(directory)) continue;
    for (const name of readdirSync(directory)) {
      if (!name.endsWith('.md')) continue;
      if (!name.startsWith('sample-')) {
        failures.push(
          `${join(directory, name)} 不是样例文件：Epic 验收期只允许 sample-*.md，真实内容入库前必须先退役本脚本`,
        );
      }
    }
  }
}

checkContentDirectories();

try {
  const repository = loadRepository(CONTENT_DIR);
  console.log(
    `内容校验通过：${repository.entries.length} 条，其中样例 ${repository.samples.length} 条`,
  );
  for (const entry of repository.entries) {
    console.log(`  ${entry.sample ? '[样例]' : '[内容]'} ${entry.kind}/${entry.slug}`);
  }
} catch (error) {
  failures.push((error as Error).message);
}

if (failures.length > 0) {
  console.error(`样例范围守护失败（${failures.length} 项）：`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
