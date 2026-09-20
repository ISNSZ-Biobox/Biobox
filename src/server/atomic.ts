import { closeSync, fsyncSync, openSync, renameSync, rmSync, writeSync } from 'node:fs';

const TEMP_SUFFIX = '.tmp';

// 失败清理属于 best effort：close / 删临时文件时的次生错误不能掩盖最初的失败。
function closeQuietly(fd: number): void {
  try {
    closeSync(fd);
  } catch {
    // 保留调用方的原始错误
  }
}

function removeTempQuietly(path: string): void {
  try {
    rmSync(path, { force: true });
  } catch {
    // 保留调用方的原始错误
  }
}

/**
 * 原子写入：把内容写进同目录的临时兄弟文件（`${path}.tmp`）→ fsync → close →
 * rename 覆盖目标。临时文件与目标同盘，rename 是原子替换；不跨盘（EXDEV 不可达），
 * 也不做 copy 回退。任何一步抛错都重新抛出最初的错误，并尽最大努力（best-effort）
 * 清理临时文件与 fd：清理自身的次生错误会被吞掉，不掩盖最初的错误。失败发生在
 * rename 之前时目标文件保持原样。
 */
export function writeFileAtomic(path: string, contents: string | Uint8Array): void {
  const temporary = `${path}${TEMP_SUFFIX}`;
  const bytes: Uint8Array = typeof contents === 'string' ? Buffer.from(contents, 'utf8') : contents;

  let fd: number | null = null;
  try {
    fd = openSync(temporary, 'w');
    let written = 0;
    while (written < bytes.byteLength) {
      written += writeSync(fd, bytes, written);
    }
    fsyncSync(fd);
    closeSync(fd);
    fd = null;
    renameSync(temporary, path);
  } catch (error) {
    if (fd !== null) closeQuietly(fd);
    removeTempQuietly(temporary);
    throw error;
  }
}
