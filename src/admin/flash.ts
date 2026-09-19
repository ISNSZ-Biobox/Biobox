import { randomUUID } from 'node:crypto';
import type { SaveFailure } from './saveSubmit.ts';

const MAX_ENTRIES = 50;

const store = new Map<string, SaveFailure>();

export function putFlash(value: SaveFailure): string {
  const token = randomUUID();
  store.set(token, value);

  while (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next();
    if (oldest.done === true) break;
    store.delete(oldest.value);
  }

  return token;
}

export function takeFlash(token: string | null): SaveFailure | null {
  if (token === null || token === '') return null;
  const value = store.get(token);
  if (value === undefined) return null;
  store.delete(token);
  return value;
}
