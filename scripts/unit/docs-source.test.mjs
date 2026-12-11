import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractExportSource, splitFrontmatter } from '../../src/docs/source.ts';

test('extractExportSource returns const object story without following exports', () => {
  const src = [
    "import { Button } from './button';",
    'export const Primary = {',
    "  args: { children: 'Hello' },",
    '};',
    '',
    'export const Secondary = { args: { children: "Bye" } };',
  ].join('\n');
  const out = extractExportSource(src, 'Primary');
  assert.equal(out, "export const Primary = {\n  args: { children: 'Hello' },\n}");
  assert.ok(extractExportSource(src, 'Secondary')?.includes('Bye'));
  assert.equal(extractExportSource(src, 'Missing'), null);
});

test('extractExportSource handles function stories and braces in strings', () => {
  const src = [
    'export function PlayFailure() {',
    '  const text = "brace } stays";',
    '  return <div>{text}</div>;',
    '}',
  ].join('\n');
  const out = extractExportSource(src, 'PlayFailure');
  assert.ok(out?.startsWith('export function PlayFailure() {'));
  assert.ok(out?.endsWith('}'));
  assert.ok(out?.includes('brace } stays'));
});

test('extractExportSource handles arrow render returning parenthesized JSX', () => {
  const src = [
    'export const Rendered = (args: { label: string }) => (',
    '  <span data-x={args.label}>{args.label}</span>',
    ');',
  ].join('\n');
  const out = extractExportSource(src, 'Rendered');
  assert.ok(out?.includes('<span'));
  assert.ok(out?.endsWith(')'));
});

test('splitFrontmatter reads title and keeps body', () => {
  const { frontmatter, body } = splitFrontmatter('---\ntitle: "Glass Button Docs"\n---\n\n# Heading\n');
  assert.equal(frontmatter.title, 'Glass Button Docs');
  assert.equal(body, '# Heading\n');
});

test('splitFrontmatter leaves plain MDX untouched', () => {
  const source = '# Heading\n\nNo frontmatter.';
  const { frontmatter, body } = splitFrontmatter(source);
  assert.deepEqual(frontmatter, {});
  assert.equal(body, source);
});
