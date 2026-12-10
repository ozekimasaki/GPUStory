import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { WorkspaceState } from './flags';
import { ERROR_CODES } from '../src/core/errors.ts';
import type { ErrorCode } from '../src/core/errors.ts';

const DENY_SEGMENTS = new Set(['.git', 'node_modules', 'dist', '.agent', '.marks', '.storycanvas', '.vrt']);
const TEXT_EXT = new Set(['.tsx', '.ts', '.json', '.css', '.html', '.md', '.txt', '.svg']);
const BINARY_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export class HttpError extends Error {
  status: number;
  code?: ErrorCode;
  constructor(status: number, message: string, code?: ErrorCode) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function inside(parent: string, child: string): boolean {
  return child === parent || child.startsWith(parent + path.sep);
}

export function resolveRoots(state: WorkspaceState): string[] {
  return state.flags.roots.map((r) => path.resolve(state.root, r));
}

/** 書込先の解決。絶対パス・..・拒否セグメント・許可ルート外・許可拡張子を拒否する。 */
export function resolveWritePath(
  state: WorkspaceState,
  rel: unknown,
  opts: { ext?: string[]; maxBytes?: number } = {},
): { abs: string; rel: string } {
  if (typeof rel !== 'string' || !rel.trim()) throw new HttpError(400, 'path が必要です', ERROR_CODES.INVALID_ARGUMENT);
  if (path.isAbsolute(rel) || rel.includes('\0')) {
    throw new HttpError(400, 'path はプロジェクトからの相対パスで指定してください', ERROR_CODES.INVALID_ARGUMENT);
  }
  const norm = path.normalize(rel).replaceAll(path.sep, '/');
  if (norm === '..' || norm.startsWith('../')) throw new HttpError(400, 'path がプロジェクト外を指しています', ERROR_CODES.OUTSIDE_ROOT);
  const abs = path.resolve(state.root, norm);
  const roots = resolveRoots(state);
  if (!roots.some((root) => inside(root, abs))) {
    throw new HttpError(403, `書込先が許可ルート外です（${state.flags.roots.join(', ')}）`, ERROR_CODES.OUTSIDE_ROOT);
  }
  for (const segment of norm.split('/')) {
    if (DENY_SEGMENTS.has(segment) || segment.startsWith('.env')) {
      throw new HttpError(403, `書込できないパス要素です: ${segment}`, ERROR_CODES.FORBIDDEN_PATH);
    }
  }
  const ext = path.extname(abs).toLowerCase();
  if (opts.ext && !opts.ext.includes(ext)) {
    throw new HttpError(400, `拡張子 ${ext || '(なし)'} はこの操作では許可されていません`, ERROR_CODES.UNSUPPORTED_EXT);
  }
  if (!opts.ext && !TEXT_EXT.has(ext) && !BINARY_EXT.has(ext)) {
    throw new HttpError(400, `拡張子 ${ext || '(なし)'} は許可されていません`, ERROR_CODES.UNSUPPORTED_EXT);
  }
  // 既存のシンボリックリンクを辿らない。
  let cursor = abs;
  for (;;) {
    try {
      if (fs.lstatSync(cursor).isSymbolicLink()) throw new HttpError(403, 'シンボリックリンクは扱いません', ERROR_CODES.FORBIDDEN_PATH);
    } catch (e) {
      if (e instanceof HttpError) throw e;
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    if (cursor === state.root || !inside(state.root, cursor)) break;
    cursor = path.dirname(cursor);
  }
  return { abs, rel: norm };
}

export async function atomicWrite(abs: string, data: Buffer, overwrite: boolean): Promise<void> {
  try {
    const st = await fsp.lstat(abs);
    if (st.isSymbolicLink()) throw new HttpError(403, 'シンボリックリンクは扱いません', ERROR_CODES.FORBIDDEN_PATH);
    if (!overwrite) throw new HttpError(409, '既に存在します（overwrite: true で置換）', ERROR_CODES.ALREADY_EXISTS);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  const tmp = path.join(path.dirname(abs), `.${path.basename(abs)}.tmp-${process.pid}-${randomUUID()}`);
  await fsp.writeFile(tmp, data, { flag: 'wx', mode: 0o644 });
  try {
    await fsp.rename(tmp, abs);
  } catch (e) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}
