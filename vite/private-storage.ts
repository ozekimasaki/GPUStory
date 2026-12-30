import fs from 'node:fs';
import path from 'node:path';

function lstatOrNull(abs: string): fs.Stats | null {
  try {
    return fs.lstatSync(abs);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

export function prepareTokenDirectory(dir: string): void {
  const stat = lstatOrNull(dir);
  if (stat) {
    if (stat.isSymbolicLink()) throw new Error(`StoryCanvas token directory must not be a symlink: ${dir}`);
    if (!stat.isDirectory()) throw new Error(`StoryCanvas token path is not a directory: ${dir}`);
    return;
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const created = fs.lstatSync(dir);
  if (created.isSymbolicLink() || !created.isDirectory()) {
    throw new Error(`StoryCanvas token directory is not a real directory: ${dir}`);
  }
}

export function assertPrivatePath(
  root: string,
  relative: string,
  kind: 'file' | 'directory' | 'either' = 'either',
): string {
  const base = path.resolve(root, '.storycanvas');
  const target = path.resolve(base, relative);
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error(`StoryCanvas private path escapes its directory: ${relative}`);
  }
  const baseStat = lstatOrNull(base);
  if (!baseStat) return target;
  if (baseStat.isSymbolicLink()) throw new Error(`StoryCanvas token directory must not be a symlink: ${base}`);
  if (!baseStat.isDirectory()) throw new Error(`StoryCanvas token path is not a directory: ${base}`);
  const segments = path.relative(base, target).split(path.sep).filter(Boolean);
  let current = base;
  for (let index = 0; index < segments.length; index += 1) {
    current = path.join(current, segments[index]);
    const stat = lstatOrNull(current);
    if (!stat) return target;
    if (stat.isSymbolicLink()) {
      throw new Error(`StoryCanvas private path must not contain a symlink: ${current}`);
    }
    if (index < segments.length - 1) {
      if (!stat.isDirectory()) throw new Error(`StoryCanvas private path is not a directory: ${current}`);
      continue;
    }
    if (kind === 'file' && !stat.isFile()) {
      throw new Error(`StoryCanvas private file is not a regular file: ${current}`);
    }
    if (kind === 'directory' && !stat.isDirectory()) {
      throw new Error(`StoryCanvas private directory is not a directory: ${current}`);
    }
  }
  return target;
}

export function appendPrivateFile(root: string, relative: string, data: string): void {
  const file = assertPrivatePath(root, relative, 'file');
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  assertPrivatePath(root, relative, 'file');
  const fd = fs.openSync(
    file,
    fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_APPEND | fs.constants.O_NOFOLLOW,
    0o600,
  );
  try {
    fs.writeSync(fd, data);
  } finally {
    fs.closeSync(fd);
  }
}
