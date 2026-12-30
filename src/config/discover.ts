import fs from 'node:fs/promises';
import path from 'node:path';

export interface DiscoveredConfig {
  root: string;
  configDir: string;
  configFile: string;
}

export async function discoverConfig(
  { cwd = process.cwd(), configFile }: { cwd?: string; configFile?: string } = {},
): Promise<DiscoveredConfig | null> {
  const start = path.resolve(cwd);
  if (configFile !== undefined) {
    const file = path.resolve(start, configFile);
    const relative = path.relative(start, file);
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error(`Config file must be inside the project root: ${file}`);
    }
    if (!(await fs.stat(file)).isFile()) throw new Error(`Config is not a file: ${file}`);
    return { root: start, configDir: path.dirname(file), configFile: file };
  }
  let root = start;
  for (;;) {
    for (const relative of ['storycanvas.config.ts', '.storybook/main.ts']) {
      const file = path.join(root, relative);
      try {
        if ((await fs.stat(file)).isFile()) return { root, configDir: path.dirname(file), configFile: file };
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
      }
    }
    const parent = path.dirname(root);
    if (parent === root) return null;
    root = parent;
  }
}
