#!/usr/bin/env node
import { assertNodeVersion } from '../mcp/node-version.mjs';
import { buildProject } from './project.mjs';

assertNodeVersion();
function argValue(name) {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value.`);
  return value;
}

try {
  const result = await buildProject({
    cwd: argValue('--root'), configFile: argValue('--config'),
    outDir: argValue('--out'), base: argValue('--base'),
  });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
