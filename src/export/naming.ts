const JS_RESERVED = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum',
  'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'new', 'null',
  'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield',
  'let', 'static', 'implements', 'interface', 'package', 'private', 'protected', 'public', 'await',
]);

/** Contract が束縛名として拒む 16 語（docs/contract-grammar.md「Lexical rules」）。 */
export const CONTRACT_RESERVED = new Set([
  'when', 'if', 'else', 'for', 'in', 'match', 'case', 'as', 'fn', 'and', 'or', 'not', 'true', 'false', 'none', 'some',
]);

export function words(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

export function pascalCase(input: string): string {
  return words(input)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');
}

export function kebabCase(input: string): string {
  return words(input)
    .map((w) => w.toLowerCase())
    .join('-');
}

export function camelCase(input: string): string {
  const p = pascalCase(input);
  return p ? p[0].toLowerCase() + p.slice(1) : p;
}

/** JS/TS の識別子として使える名前にする。予約語は `<name>Prop` に逃がす。 */
export function safeIdent(input: string, fallback: string, reserved: ReadonlySet<string> = JS_RESERVED): string {
  let s = input.replace(/[^A-Za-z0-9_$]/g, '_');
  if (!/^[A-Za-z_$]/.test(s)) s = `_${s}`;
  if (reserved.has(s)) s = `${s}Prop`;
  return s || fallback;
}

/** Contract の名前規則（英字/下線で始まり、ハイフンは直後に英字が続くときだけ）。 */
export function contractIdent(input: string, fallback: string): string {
  let s = input.replace(/[^A-Za-z0-9_-]/g, '_');
  s = s.replace(/-+(?![A-Za-z])/g, '_');
  if (!/^[A-Za-z_]/.test(s)) s = `_${s}`;
  if (CONTRACT_RESERVED.has(s)) s = `${s}Prop`;
  return s || fallback;
}

export function uniqueName(base: string, used: Set<string>): string {
  let name = base;
  let i = 2;
  while (used.has(name)) name = `${base}${i++}`;
  used.add(name);
  return name;
}
