import { createInterface } from 'node:readline/promises';
import { addUser, readUsers, resetPassword, AuthError } from '../src/server/auth.ts';

const DATA_DIR = 'data';

async function prompt(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

async function promptHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY) return prompt(question);
  process.stdout.write(question);
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    let value = '';
    const onData = (chunk: Buffer): void => {
      const char = chunk.toString('utf8');
      if (char === '\n' || char === '\r' || char === '\u0004') {
        stdin.setRawMode(wasRaw);
        stdin.pause();
        stdin.off('data', onData);
        process.stdout.write('\n');
        resolve(value.trim());
        return;
      }
      if (char === '\u0003') {
        process.stdout.write('\n');
        process.exit(130);
      }
      if (char === '\u007f') {
        value = value.slice(0, -1);
        return;
      }
      value += char;
    };
    stdin.on('data', onData);
  });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const reset = args.includes('--reset');
  const username = (args.find((arg) => !arg.startsWith('--')) ?? '').toLowerCase();

  if (username === '') {
    console.error('用法：node scripts/add-user.ts <username> [--reset]');
    const existing = readUsers(DATA_DIR);
    if (existing.length > 0) {
      console.error(`现有账号：${existing.map((user) => user.username).join(', ')}`);
    } else {
      console.error('当前还没有任何账号。');
    }
    process.exit(1);
  }

  try {
    if (reset) {
      const password = await promptHidden(`给 ${username} 设置新密码（至少 10 位）：`);
      const confirm = await promptHidden('再输入一次：');
      if (password !== confirm) throw new AuthError('mismatch', '两次输入不一致');
      await resetPassword(DATA_DIR, username, password);
      console.log(`已重置 ${username} 的密码，并已吊销该账号的全部旧会话。`);
      return;
    }

    const displayName = await prompt('显示名（可留空）：');
    const password = await promptHidden('密码（至少 10 位）：');
    const confirm = await promptHidden('再输入一次：');
    if (password !== confirm) throw new AuthError('mismatch', '两次输入不一致');

    const user = await addUser(DATA_DIR, username, password, displayName);
    console.log(`已创建账号 ${user.username}（${user.displayName}）。`);
    console.log(`密码 hash 已写入 ${DATA_DIR}/users.json，文件中不含明文。`);
  } catch (error) {
    if (error instanceof AuthError) {
      console.error(`失败：${error.message}`);
      process.exit(1);
    }
    throw error;
  }
}

await main();
