#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';

const contract = JSON.parse(readFileSync(new URL('../contract/tools.json', import.meta.url), 'utf8'));
const output = new URL('../docs/mcp-tools.md', import.meta.url);
const lines = [
  '# MCP tool reference', '',
  'Generated from `contract/tools.json`. Do not edit this reference manually.', '',
  `Protocol: **${contract.protocol}**. Public tools: **${contract.toolCount}**, including aliases.`, '',
  'Run `node cli/storycanvas.mjs tools` for the same schemas. Tool descriptions and field descriptions below retain the canonical Japanese text.', '',
  '## Connection and safety', '',
  'Start the local dev server and open its URL in a browser before calling page tools. CLI and MCP authenticate automatically using the private per-port token in `.storycanvas/`. No model API key is required for an external agent to use MCP.', '',
  'Write, scaffold, code generation and eval are disabled by default. Check `capabilities` first. GitHub comments default to a dry-run draft; only an explicit `dryRun: false` posts, so show the target and body and obtain explicit approval before doing that. `eval_page` defaults to a DOM-free worker; DOM execution requires explicit opt-in.', '',
  '## Tools', '',
  ...contract.tools.map((tool) => `- [\`${tool.name}\`](#${tool.name.replaceAll('_', '-')})`), '',
];
for (const tool of contract.tools) {
  lines.push(`## ${tool.name}`, '', tool.description, '', '```json', JSON.stringify(tool.parameters, null, 2), '```', '');
}
lines.push('## Error codes', '', '| Name | Code |', '| --- | --- |');
for (const [name, code] of Object.entries(contract.errorCodes)) lines.push(`| ${name} | \`${code}\` |`);
lines.push('', 'MCP failures set `isError` and expose the stable code in `_meta["storycanvas/code"]`. Do not parse localized error messages.', '');
const text = lines.join('\n');
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== text) {
    console.error('docs: MCP reference is stale; run npm run gen:contract');
    process.exitCode = 1;
  } else console.log('docs: MCP reference is current');
} else {
  writeFileSync(output, text);
  console.log('docs: generated MCP reference');
}
