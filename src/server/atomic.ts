import { renameSync, writeFileSync } from 'node:fs';

const TEMP_SUFFIX = '.tmp';

export function writeFileAtomic(path: string, contents: string): void {
  const temporary = `${path}${TEMP_SUFFIX}`;
  writeFileSync(temporary, contents, 'utf8');
  renameSync(temporary, path);
}
