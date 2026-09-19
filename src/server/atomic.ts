import { renameSync, writeFileSync } from 'node:fs';

const TEMP_SUFFIX = '.tmp';

export function writeFileAtomic(path: string, contents: string | Uint8Array): void {
  const temporary = `${path}${TEMP_SUFFIX}`;
  writeFileSync(temporary, contents);
  renameSync(temporary, path);
}
