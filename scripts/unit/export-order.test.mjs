import test from 'node:test';
import assert from 'node:assert/strict';
import { exportOrderOf } from '../../src/stories/exportOrder.ts';

test('exportOrderOf follows source order, not sorted namespace order', () => {
  const source = `
import type { Meta } from 'x';
const meta = { title: 'X' };
export default meta;
export const Default = {};
export const Secondary = {};
export const Outline = {};
export const Destructive = {};
`;
  assert.deepEqual(exportOrderOf(source), ['Default', 'Secondary', 'Outline', 'Destructive']);
});

test('exportOrderOf handles declarations and export lists', () => {
  const source = `
export function Zebra() {}
export const Alpha = {};
export { Beta as Gamma, Delta };
export class Epsilon {}
`;
  assert.deepEqual(exportOrderOf(source), ['Zebra', 'Alpha', 'Gamma', 'Delta', 'Epsilon']);
});
