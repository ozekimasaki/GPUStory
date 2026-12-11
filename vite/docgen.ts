import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'react-docgen';
import type { Plugin } from 'vite';

const VIRTUAL_ID = 'virtual:sc-docgen';
const RESOLVED_ID = `\0${VIRTUAL_ID}`;

export interface DocgenProp {
  name: string;
  type: string | null;
  required: boolean;
  defaultValue: string | null;
  description: string;
}

export interface DocgenComponent {
  displayName: string;
  description: string;
  filePath: string;
  props: DocgenProp[];
}

interface ParsedDoc {
  displayName?: string | null;
  description?: string;
  filePath?: string;
  props?: Record<
    string,
    { type?: { name?: string } | null; required?: boolean; defaultValue?: { value?: string } | null; description?: string }
  >;
}

const SKIP = /(?:\.stories\.tsx?|\.test\.tsx?|\.d\.ts|\.spec\.tsx?)$/;

async function listSources(dir: string, out: string[]): Promise<void> {
  let entries: Array<{ name: string; isDirectory: () => boolean }>;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      await listSources(full, out);
    } else if (/\.(?:tsx|jsx)$/.test(entry.name) && !SKIP.test(entry.name)) {
      out.push(full);
    }
  }
}

/**
 * react-docgen を Vite の仮想モジュール `virtual:sc-docgen` として公開する。
 * クライアントはコンポーネント名（displayName / 関数名）で props 情報を引く。
 */
export function docgenPlugin(): Plugin {
  let srcDir = path.resolve(process.cwd(), 'src');
  const cache = new Map<string, { mtimeMs: number; docs: ParsedDoc[] }>();

  async function parseFile(file: string): Promise<ParsedDoc[]> {
    const info = await stat(file);
    const cached = cache.get(file);
    if (cached && cached.mtimeMs === info.mtimeMs) return cached.docs;
    let docs: ParsedDoc[] = [];
    try {
      const source = await readFile(file, 'utf8');
      docs = parse(source, { filename: file }) as ParsedDoc[];
    } catch {
      docs = [];
    }
    cache.set(file, { mtimeMs: info.mtimeMs, docs });
    return docs;
  }

  async function collect(): Promise<Record<string, DocgenComponent>> {
    const files: string[] = [];
    await listSources(srcDir, files);
    const out: Record<string, DocgenComponent> = {};
    for (const file of files) {
      for (const doc of await parseFile(file)) {
        const name = doc.displayName?.trim() || path.basename(file).replace(/\.(?:tsx|jsx)$/, '');
        // props が空でも登録する（Storybook の docgen は Controls の対象名として使う）。
        const props: DocgenProp[] = Object.entries(doc.props ?? {}).map(([propName, prop]) => ({
          name: propName,
          type: prop.type?.name ?? null,
          required: prop.required === true,
          defaultValue: prop.defaultValue?.value ?? null,
          description: prop.description ?? '',
        }));
        out[name] = {
          displayName: name,
          description: doc.description ?? '',
          filePath: path.relative(srcDir, file),
          props: props.sort((a, b) => a.name.localeCompare(b.name)),
        };
      }
    }
    return out;
  }

  return {
    name: 'storycanvas-docgen',
    enforce: 'pre',
    configResolved(config) {
      srcDir = path.resolve(config.root, 'src');
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : null;
    },
    async load(id) {
      if (id !== RESOLVED_ID) return null;
      const data = await collect();
      return `export default ${JSON.stringify(data)};`;
    },
    configureServer(server) {
      const invalidate = (file: string) => {
        if (!file.startsWith(srcDir)) return;
        if (!/\.(?:tsx|jsx)$/.test(file) || SKIP.test(file)) return;
        cache.delete(file);
        const mod = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
      };
      server.watcher.on('add', invalidate);
      server.watcher.on('change', invalidate);
      server.watcher.on('unlink', invalidate);
    },
  };
}
