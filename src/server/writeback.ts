import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { validateEntry, type RawEntry } from '../content-engine/entry.ts';
import { ValidationError } from '../content-engine/errors.ts';
import { kindDirectory, loadTaxonomy } from '../content-engine/reference.ts';
import { renderBody, serializeEntry } from '../content-engine/serialize.ts';
import {
  IMAGE_EXTENSIONS,
  SAMPLE_SLUG_PREFIX,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  type Entry,
  type Kind,
} from '../content-engine/types.ts';
import { writeFileAtomic } from './atomic.ts';
import { today } from './auth.ts';
import { git, headOf, pushWithRetry, rollback, type RestorePlan } from './git.ts';
import { rebuildIndex } from './search.ts';

const KINDS: readonly Kind[] = ['molecule', 'concept', 'case', 'resource', 'help'];
const IMAGE_MAX_BYTES = 1024 * 1024;

export interface UploadedImage {
  fileName: string;
  bytes: Uint8Array;
}

export interface SaveDraft {
  kind: Kind;
  intent: 'create' | 'update';
  fields: Record<string, unknown>;
  blocks: Record<string, string>;
  image: UploadedImage | null;
}

export interface SaveRoots {
  repoRoot: string;
  contentRoot: string;
  imagesRoot: string;
  rebuild?: () => void;
}

export type SaveOutcome =
  | { ok: true; action: 'create' | 'update'; slug: string }
  | { ok: false; status: number; code: string; field?: string };

let tail: Promise<unknown> = Promise.resolve();

export function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(
    () => task(),
    () => task(),
  );
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function entryPath(roots: SaveRoots, kind: Kind, slug: string): string {
  return join(roots.contentRoot, kindDirectory(kind), `${slug}.md`);
}

function isSlugTaken(roots: SaveRoots, slug: string): boolean {
  return KINDS.some((kind) => existsSync(entryPath(roots, kind, slug)));
}

function imageExtension(fileName: string): string | null {
  const parts = fileName.split('.');
  if (parts.length !== 2) return null;
  const extension = parts[1] ?? '';
  return (IMAGE_EXTENSIONS as readonly string[]).includes(extension) ? extension : null;
}

function toRawEntry(
  draft: SaveDraft,
  actor: string,
  path: string,
  slug: string,
  imageName: string | null,
): RawEntry {
  const frontmatter: Record<string, unknown> = {
    ...draft.fields,
    slug,
    kind: draft.kind,
    author: actor,
    updatedAt: today(),
  };
  // 上传的图片必须写进 frontmatter：否则文件落了盘而词条从不引用它，前台永远显示不出来，
  // 而且那个文件从落地那一刻就是孤儿。表单的上传分支只产出 File，不会写 fields.image。
  if (imageName !== null) frontmatter.image = imageName;
  if (slug.startsWith(SAMPLE_SLUG_PREFIX)) frontmatter.sample = true;

  return {
    path,
    directoryKind: draft.kind,
    fileName: `${slug}.md`,
    frontmatter,
    body: renderBody(draft.kind, draft.blocks),
  };
}

export async function saveEntry(
  draft: SaveDraft,
  actor: string,
  roots: SaveRoots,
): Promise<SaveOutcome> {
  return withWriteLock(async (): Promise<SaveOutcome> => {
    const slug = draft.fields.slug;
    if (typeof slug !== 'string' || slug.length > SLUG_MAX_LENGTH || !SLUG_PATTERN.test(slug)) {
      return { ok: false, status: 400, code: 'invalid_field', field: 'slug' };
    }

    const path = entryPath(roots, draft.kind, slug);
    const existed = existsSync(path);

    if (draft.intent === 'create' && isSlugTaken(roots, slug)) {
      return { ok: false, status: 400, code: 'slug_taken', field: 'slug' };
    }
    if (draft.intent === 'update' && !existed) {
      return { ok: false, status: 404, code: 'entry_not_found' };
    }

    let imagePath: string | null = null;
    let imageName: string | null = null;
    if (draft.image !== null) {
      const extension = imageExtension(draft.image.fileName);
      if (extension === null || draft.image.bytes.byteLength === 0) {
        return { ok: false, status: 415, code: 'bad_image' };
      }
      if (draft.image.bytes.byteLength > IMAGE_MAX_BYTES) {
        return { ok: false, status: 413, code: 'image_too_large' };
      }
      imagePath = join(roots.imagesRoot, `${slug}.${extension}`);
      imageName = `${slug}.${extension}`;
    }

    let entry: Entry;
    try {
      entry = validateEntry(
        toRawEntry(draft, actor, path, slug, imageName),
        loadTaxonomy(roots.contentRoot),
      );
    } catch (error) {
      if (error instanceof ValidationError) {
        return { ok: false, status: 400, code: 'invalid_field', field: error.field };
      }
      throw error;
    }

    const action = existed ? 'update' : 'create';

    // 同一 slug 下不再被引用的图片：勾选移除、换扩展名，都会在这里被清理（DEC-12 无孤儿图片）。
    const staleImages = readdirSync(roots.imagesRoot)
      .filter((name) => name.startsWith(`${slug}.`) && name !== entry.image)
      .map((name) => join(roots.imagesRoot, name));

    const preHead = await headOf(roots.repoRoot);
    const restore: RestorePlan = [{ path, previous: existed ? readFileSync(path, 'utf8') : null }];
    if (imagePath !== null) {
      restore.push({
        path: imagePath,
        previous: existsSync(imagePath) ? readFileSync(imagePath) : null,
      });
    }
    for (const stale of staleImages) restore.push({ path: stale, previous: readFileSync(stale) });

    const failed = async (status: number, code: string): Promise<SaveOutcome> => {
      await rollback(roots.repoRoot, preHead, restore);
      return { ok: false, status, code };
    };

    try {
      writeFileAtomic(path, serializeEntry(entry));
      if (imagePath !== null && draft.image !== null) writeFileAtomic(imagePath, draft.image.bytes);
      for (const stale of staleImages) rmSync(stale);

      const staged = [path, ...(imagePath === null ? [] : [imagePath]), ...staleImages].map((file) =>
        relative(roots.repoRoot, file),
      );
      if (!(await git(['add', '--', ...staged], roots.repoRoot)).ok) {
        return await failed(500, 'write_failed');
      }

      const message = `content(${draft.kind}/${slug}): ${action} by ${actor}`;
      if (!(await git(['commit', '--allow-empty', '-m', message], roots.repoRoot)).ok) {
        return await failed(500, 'write_failed');
      }

      if ((await pushWithRetry(roots.repoRoot)) === 'conflict') {
        return await failed(409, 'push_conflict');
      }
    } catch (error) {
      await rollback(roots.repoRoot, preHead, restore);
      throw error;
    }

    (roots.rebuild ?? rebuildIndex)();
    return { ok: true, action, slug };
  });
}
