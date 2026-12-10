/** JSON story の `when` 条件式。任意 JS は評価しない（許可した形だけを解釈する）。 */
import type { StateScalar } from './spec.ts';

export type StateRecord = Record<string, StateScalar>;

const WHEN_RE = /^(!)?\s*([A-Za-z][A-Za-z0-9_-]{0,31})(?:\s*(==|!=)\s*(?:"([^"\\\n]{0,40})"|'([^'\\\n]{0,40})'|([A-Za-z0-9_.:-]{1,40})))?$/;

/** 条件式が構文として正しいか（キーの存在確認は spec 検証側で行う）。 */
export function isWhenExpression(expr: string): boolean {
  return WHEN_RE.test(expr);
}

function literalOf(match: RegExpExecArray): string | null {
  if (!match[3]) return null;
  return match[4] ?? match[5] ?? match[6] ?? '';
}

/** state に対して条件式を評価する。解釈できない式は false（描画しない）。 */
export function evalWhen(expr: string, state: StateRecord): boolean {
  const match = WHEN_RE.exec(expr);
  if (!match) return false;
  const negate = !!match[1];
  const key = match[2];
  const value = state[key];
  let result = !!value;
  const literal = literalOf(match);
  if (literal !== null) {
    let equal: boolean;
    if (literal === 'true') equal = value === true;
    else if (literal === 'false') equal = value === false;
    else if (literal === 'null') equal = value === null;
    else if (/^-?\d+(\.\d+)?$/.test(literal)) equal = typeof value === 'number' ? value === Number(literal) : String(value ?? '') === literal;
    else equal = String(value ?? '') === literal;
    result = match[3] === '==' ? equal : !equal;
  }
  return negate ? !result : result;
}
