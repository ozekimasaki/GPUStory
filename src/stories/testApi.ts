// `storybook/test` の互換面。`fn` / `expect` / `step` / `userEvent` / `within` /
// `fireEvent` / `waitFor` / `spyOn` を、追加依存なしでブラウザ内に実装する。
// play 関数と Interactions 検証はこの API だけを使う。
import { createSpy, type SpyCall, type SpyFn } from './actions.ts';
import { runStep } from './lifecycle.ts';

export { createSpy as fn, type SpyCall, type SpyFn };

type AnyFn = (...args: any[]) => any;

const ASYMMETRIC = Symbol('storybook-test-asymmetric');

export interface AsymmetricMatcher {
  readonly [ASYMMETRIC]: true;
  matches(value: unknown): boolean;
  toString(): string;
}

function isAsymmetric(value: unknown): value is AsymmetricMatcher {
  return !!value && typeof value === 'object' && (value as { [ASYMMETRIC]?: unknown })[ASYMMETRIC] === true;
}

function asymmetric(description: string, matches: (value: unknown) => boolean): AsymmetricMatcher {
  return {
    [ASYMMETRIC]: true,
    matches,
    toString: () => description,
  };
}

function display(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'function') return `ƒ ${(value as { name?: string }).name || 'anonymous'}`;
  if (value instanceof Date) return value.toISOString();
  if (typeof Element !== 'undefined' && value instanceof Element) return `<${value.tagName.toLowerCase()}>`;
  if (isAsymmetric(value)) return value.toString();
  try {
    const text = JSON.stringify(value);
    return text === undefined ? String(value) : text;
  } catch {
    return String(value);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (isAsymmetric(a)) return a.matches(b);
  if (isAsymmetric(b)) return b.matches(a);
  if (Object.is(a, b)) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof RegExp && b instanceof RegExp) return a.source === b.source && a.flags === b.flags;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => deepEqual(value, b[index]));
  }
  if (isRecord(a) && isRecord(b)) {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((key) => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key]));
  }
  return false;
}

function fail(message: string): never {
  throw new Error(message);
}

export class Expectation {
  private readonly received: unknown;
  private readonly negated: boolean;

  constructor(received: unknown, negated = false) {
    this.received = received;
    this.negated = negated;
  }

  get not(): Expectation {
    return new Expectation(this.received, !this.negated);
  }

  private assert(pass: boolean, message: string): void {
    if (this.negated ? pass : !pass) fail(`${this.negated ? 'not: ' : ''}${message}`);
  }

  toBe(expected: unknown): void {
    this.assert(Object.is(this.received, expected), `expected ${display(this.received)} to be ${display(expected)}`);
  }

  toEqual(expected: unknown): void {
    this.assert(
      deepEqual(this.received, expected),
      `expected ${display(this.received)} to equal ${display(expected)}`,
    );
  }

  toStrictEqual(expected: unknown): void {
    this.toEqual(expected);
  }

  toMatchObject(expected: unknown): void {
    const subset = (actual: unknown, wanted: unknown): boolean => {
      if (isAsymmetric(wanted)) return wanted.matches(actual);
      if (Array.isArray(wanted)) {
        return Array.isArray(actual) && wanted.every((item, index) => subset(actual[index], item));
      }
      if (isRecord(wanted)) {
        return isRecord(actual) && Object.keys(wanted).every((key) => subset(actual[key], wanted[key]));
      }
      return deepEqual(actual, wanted);
    };
    this.assert(subset(this.received, expected), `expected ${display(this.received)} to match ${display(expected)}`);
  }

  toBeTruthy(): void {
    this.assert(!!this.received, `expected ${display(this.received)} to be truthy`);
  }

  toBeFalsy(): void {
    this.assert(!this.received, `expected ${display(this.received)} to be falsy`);
  }

  toBeNull(): void {
    this.assert(this.received === null, `expected ${display(this.received)} to be null`);
  }

  toBeUndefined(): void {
    this.assert(this.received === undefined, `expected ${display(this.received)} to be undefined`);
  }

  toBeDefined(): void {
    this.assert(this.received !== undefined, `expected ${display(this.received)} to be defined`);
  }

  toBeNaN(): void {
    this.assert(Number.isNaN(this.received), `expected ${display(this.received)} to be NaN`);
  }

  toBeInstanceOf(expected: new (...args: any[]) => any): void {
    this.assert(this.received instanceof expected, `expected ${display(this.received)} to be instance of ${expected.name}`);
  }

  toContain(expected: unknown): void {
    const received = this.received;
    const pass =
      typeof received === 'string'
        ? received.includes(String(expected))
        : Array.isArray(received)
          ? received.some((value) => Object.is(value, expected) || deepEqual(value, expected))
          : false;
    this.assert(pass, `expected ${display(received)} to contain ${display(expected)}`);
  }

  toContainEqual(expected: unknown): void {
    this.assert(
      Array.isArray(this.received) && this.received.some((value) => deepEqual(value, expected)),
      `expected ${display(this.received)} to contain an equal ${display(expected)}`,
    );
  }

  toHaveLength(expected: number): void {
    const length = (this.received as { length?: unknown })?.length;
    this.assert(length === expected, `expected length ${String(length)} to be ${expected}`);
  }

  toMatch(expected: string | RegExp): void {
    const text = String(this.received ?? '');
    const pass = typeof expected === 'string' ? text.includes(expected) : expected.test(text);
    this.assert(pass, `expected ${display(text)} to match ${display(expected)}`);
  }

  toBeGreaterThan(expected: number): void {
    this.assert(Number(this.received) > expected, `expected ${display(this.received)} > ${expected}`);
  }

  toBeGreaterThanOrEqual(expected: number): void {
    this.assert(Number(this.received) >= expected, `expected ${display(this.received)} >= ${expected}`);
  }

  toBeLessThan(expected: number): void {
    this.assert(Number(this.received) < expected, `expected ${display(this.received)} < ${expected}`);
  }

  toBeLessThanOrEqual(expected: number): void {
    this.assert(Number(this.received) <= expected, `expected ${display(this.received)} <= ${expected}`);
  }

  toHaveProperty(path: string | readonly string[], expected?: unknown): void {
    const parts = typeof path === 'string' ? path.split('.').filter(Boolean) : [...path];
    let value: unknown = this.received;
    let found = true;
    for (const part of parts) {
      if (!value || typeof value !== 'object' || !(part in (value as object))) {
        found = false;
        break;
      }
      value = (value as Record<string, unknown>)[part];
    }
    const pass = expected === undefined ? found : found && deepEqual(value, expected);
    this.assert(pass, `expected property ${parts.join('.')} ${expected === undefined ? '' : `= ${display(expected)} `}on ${display(this.received)}`);
  }

  private calls(): readonly { args: readonly unknown[] }[] {
    const mock = (this.received as { mock?: { calls?: readonly { args: readonly unknown[] }[] } })?.mock;
    return mock?.calls ?? [];
  }

  toHaveBeenCalled(): void {
    this.assert(this.calls().length > 0, `expected ${display(this.received)} to have been called`);
  }

  toHaveBeenCalledTimes(expected: number): void {
    this.assert(
      this.calls().length === expected,
      `expected ${expected} calls, got ${this.calls().length}`,
    );
  }

  toHaveBeenCalledWith(...expected: readonly unknown[]): void {
    const pass = this.calls().some((call) => deepEqual([...call.args], expected));
    this.assert(pass, `expected last call arguments to include ${display(expected)}`);
  }

  toHaveBeenLastCalledWith(...expected: readonly unknown[]): void {
    const calls = this.calls();
    const last = calls[calls.length - 1];
    this.assert(!!last && deepEqual([...last.args], expected), `expected last call with ${display(expected)}`);
  }

  toThrow(expected?: string | RegExp | (new (...args: any[]) => Error)): void {
    if (typeof this.received !== 'function') fail(`expected ${display(this.received)} to be a function`);
    let thrown: unknown;
    let didThrow = false;
    try {
      (this.received as AnyFn)();
    } catch (error) {
      didThrow = true;
      thrown = error;
    }
    this.assert(didThrow, `expected ${display(this.received)} to throw`);
    if (!didThrow || expected === undefined) return;
    if (expected instanceof RegExp) {
      this.assert(expected.test(String((thrown as Error)?.message ?? thrown)), `expected thrown message to match ${display(expected)}`);
    } else if (typeof expected === 'string') {
      this.assert(
        String((thrown as Error)?.message ?? thrown).includes(expected),
        `expected thrown message to contain ${display(expected)}`,
      );
    } else {
      this.assert(thrown instanceof expected, `expected thrown error to be ${expected.name}`);
    }
  }

  async resolvesTo(expected: unknown): Promise<void> {
    const value = await (this.received as Promise<unknown>);
    new Expectation(value, this.negated).toEqual(expected);
  }

  async rejectsWith(expected?: string | RegExp): Promise<void> {
    let thrown: unknown;
    let didReject = false;
    try {
      await (this.received as Promise<unknown>);
    } catch (error) {
      didReject = true;
      thrown = error;
    }
    this.assert(didReject, `expected promise to reject`);
    if (!didReject || expected === undefined) return;
    const message = String((thrown as Error)?.message ?? thrown);
    const pass = typeof expected === 'string' ? message.includes(expected) : expected.test(message);
    this.assert(pass, `expected rejection ${display(message)} to match ${display(expected)}`);
  }
}

export interface ExpectFunction {
  (received: unknown): Expectation;
  any(sample: unknown): AsymmetricMatcher;
  anything(): AsymmetricMatcher;
  stringContaining(text: string): AsymmetricMatcher;
  objectContaining(shape: Record<string, unknown>): AsymmetricMatcher;
  arrayContaining(items: readonly unknown[]): AsymmetricMatcher;
}

export const expect: ExpectFunction = Object.assign(
  (received: unknown) => new Expectation(received),
  {
    any(sample: unknown): AsymmetricMatcher {
      return asymmetric(`Any<${typeof sample}>`, (value) => {
        if (sample === String) return typeof value === 'string' || value instanceof String;
        if (sample === Number) return typeof value === 'number' || value instanceof Number;
        if (sample === Boolean) return typeof value === 'boolean' || value instanceof Boolean;
        if (sample === Function) return typeof value === 'function';
        if (sample === Object) return !!value && typeof value === 'object';
        if (sample === Array) return Array.isArray(value);
        return typeof sample === 'function' && value instanceof (sample as new (...args: any[]) => unknown);
      });
    },
    anything(): AsymmetricMatcher {
      return asymmetric('Anything', (value) => value !== null && value !== undefined);
    },
    stringContaining(text: string): AsymmetricMatcher {
      return asymmetric(`StringContaining(${display(text)})`, (value) => typeof value === 'string' && value.includes(text));
    },
    objectContaining(shape: Record<string, unknown>): AsymmetricMatcher {
      return asymmetric('ObjectContaining', (value) => {
        if (!isRecord(value)) return false;
        return Object.keys(shape).every((key) => deepEqual(value[key], shape[key]));
      });
    },
    arrayContaining(items: readonly unknown[]): AsymmetricMatcher {
      return asymmetric('ArrayContaining', (value) => {
        if (!Array.isArray(value)) return false;
        return items.every((item) => value.some((entry) => deepEqual(entry, item)));
      });
    },
  },
);

/** play 内の `step('name', async () => ...)`。Interactions パネルへ実行ログを残す。 */
export function step(name: string, body: () => unknown | Promise<unknown>): Promise<unknown> {
  return runStep(name, body);
}

function resolveElement(target: unknown): HTMLElement {
  if (target instanceof HTMLElement) return target;
  if (typeof target === 'string') {
    const found = document.querySelector(target);
    if (found instanceof HTMLElement) return found;
  }
  fail(`userEvent: element not found (${display(target)})`);
}

function setNativeValue(element: HTMLElement, value: string, dispatch = true): void {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(element, value);
    else element.value = value;
  } else if (element instanceof HTMLSelectElement) {
    element.value = value;
  } else {
    element.textContent = value;
  }
  if (dispatch) element.dispatchEvent(new Event('input', { bubbles: true }));
}

function keyboardKey(text: string): { key: string; code: string } {
  const special = /^\{(.+)\}$/.exec(text);
  if (special) {
    const name = special[1].replace(/\//g, '');
    const key = name === 'Space' ? ' ' : name;
    return { key, code: name };
  }
  return { key: text, code: text };
}

async function type(target: unknown, text: string): Promise<void> {
  const element = resolveElement(target);
  element.focus();
  for (const char of text) {
    const { key, code } = keyboardKey(char);
    element.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true }));
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      setNativeValue(element, `${element.value}${char}`);
    }
    element.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true }));
  }
}

async function keyboard(text: string, options: { target?: unknown } = {}): Promise<void> {
  const element = options.target ? resolveElement(options.target) : (document.activeElement as HTMLElement | null) ?? document.body;
  for (const part of text.match(/\{[^}]+\}|./g) ?? []) {
    const { key, code } = keyboardKey(part);
    element.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true }));
    element.dispatchEvent(new KeyboardEvent('keypress', { key, code, bubbles: true }));
    element.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true }));
  }
}

const pointer = {
  async click(target: unknown): Promise<void> {
    resolveElement(target).click();
  },
};

interface UserEventApi {
  click(target: unknown): Promise<void>;
  dblClick(target: unknown): Promise<void>;
  hover(target: unknown): Promise<void>;
  unhover(target: unknown): Promise<void>;
  type(target: unknown, text: string): Promise<void>;
  keyboard(text: string, options?: { target?: unknown }): Promise<void>;
  clear(target: unknown): Promise<void>;
  selectOptions(target: unknown, values: string | readonly string[]): Promise<void>;
  tab(options?: { shift?: boolean }): Promise<void>;
  pointer: { click(target: unknown): Promise<void> };
  setup(): UserEventApi;
}

const userEventApi: UserEventApi = {
  async click(target: unknown): Promise<void> {
    const element = resolveElement(target);
    element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    element.click();
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  },
  async dblClick(target: unknown): Promise<void> {
    const element = resolveElement(target);
    element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    element.click();
  },
  async hover(target: unknown): Promise<void> {
    const element = resolveElement(target);
    element.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    element.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  },
  async unhover(target: unknown): Promise<void> {
    const element = resolveElement(target);
    element.dispatchEvent(new PointerEvent('pointerout', { bubbles: true }));
    element.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
  },
  type,
  keyboard,
  async clear(target: unknown): Promise<void> {
    const element = resolveElement(target);
    setNativeValue(element, '');
    element.dispatchEvent(new Event('change', { bubbles: true }));
  },
  async selectOptions(target: unknown, values: string | readonly string[]): Promise<void> {
    const element = resolveElement(target);
    const wanted = new Set(Array.isArray(values) ? values : [values]);
    if (element instanceof HTMLSelectElement) {
      for (const option of [...element.options]) option.selected = wanted.has(option.value) || wanted.has(option.text);
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }
  },
  async tab(options: { shift?: boolean } = {}): Promise<void> {
    const focusable = [...document.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
      (element) => !element.hasAttribute('disabled') && element.offsetParent !== null,
    );
    if (focusable.length === 0) return;
    const current = focusable.indexOf(document.activeElement as HTMLElement);
    const next = (current + (options.shift ? -1 : 1) + focusable.length) % focusable.length;
    focusable[next]?.focus();
  },
  pointer,
  setup(): UserEventApi {
    return userEventApi;
  },
};

export const userEvent = userEventApi;

function elementText(element: Element): string {
  return (element.textContent ?? '').trim();
}

function textMatches(element: Element, matcher: string | RegExp): boolean {
  const text = elementText(element);
  return typeof matcher === 'string' ? text === matcher : matcher.test(text);
}

const ROLE_SELECTORS: Record<string, string> = {
  button: 'button, [role="button"]',
  link: 'a[href], [role="link"]',
  textbox: 'input:not([type]), input[type="text"], input[type="search"], textarea, [role="textbox"]',
  checkbox: 'input[type="checkbox"], [role="checkbox"]',
  radio: 'input[type="radio"], [role="radio"]',
  combobox: 'select, [role="combobox"]',
  heading: 'h1, h2, h3, h4, h5, h6, [role="heading"]',
  img: 'img, [role="img"]',
};

export function within(container: HTMLElement | Document = document.body) {
  const all = <T extends Element = HTMLElement>(selector: string): T[] => [...container.querySelectorAll<T>(selector)];
  const one = <T extends Element = HTMLElement>(selector: string, message: string): T => {
    const found = all<T>(selector)[0];
    if (!found) fail(`Unable to find ${message}`);
    return found;
  };
  const query = (selector: string): HTMLElement | null => all(selector)[0] ?? null;

  const queries = {
    getByTestId: (id: string): HTMLElement => one(`[data-testid="${id}"]`, `data-testid="${id}"`),
    queryByTestId: (id: string): HTMLElement | null => query(`[data-testid="${id}"]`),
    getAllByTestId: (id: string): HTMLElement[] => all(`[data-testid="${id}"]`),
    getByText: (matcher: string | RegExp): HTMLElement => {
      const found = all('*').find((element) => textMatches(element, matcher));
      if (!found) fail(`Unable to find text ${display(matcher)}`);
      return found as HTMLElement;
    },
    queryByText: (matcher: string | RegExp): HTMLElement | null =>
      (all('*').find((element) => textMatches(element, matcher)) as HTMLElement | undefined) ?? null,
    getByRole: (role: string, options: { name?: string | RegExp } = {}): HTMLElement => {
      const selector = ROLE_SELECTORS[role] ?? `[role="${role}"]`;
      const found = all(selector).find((element) => !options.name || textMatches(element, options.name));
      if (!found) fail(`Unable to find role="${role}"`);
      return found as HTMLElement;
    },
    getByLabelText: (label: string): HTMLElement => {
      const text = label.replace(/"/g, '\\"');
      const control = query(`[aria-label="${text}"], label[data-label="${text}"] + *`);
      if (control) return control;
      const labelElement = all('label').find((element) => textMatches(element, label));
      const target = labelElement?.getAttribute('for');
      const byFor = target ? query(`#${CSS.escape(target)}`) : labelElement?.querySelector('input, select, textarea');
      if (!byFor) fail(`Unable to find label ${display(label)}`);
      return byFor as HTMLElement;
    },
    getByDisplayValue: (value: string): HTMLElement => {
      const found = all('input, textarea, select').find(
        (element) => (element as HTMLInputElement).value === value,
      );
      if (!found) fail(`Unable to find display value ${display(value)}`);
      return found as HTMLElement;
    },
    findByTestId: async (id: string): Promise<HTMLElement> =>
      waitFor(() => one<HTMLElement>(`[data-testid="${id}"]`, `data-testid="${id}"`), { label: `findByTestId(${id})` }),
    findByText: async (matcher: string | RegExp): Promise<HTMLElement> =>
      waitFor(
        () => {
          const found = all('*').find((element) => textMatches(element, matcher));
          if (!found) throw new Error(`text ${display(matcher)} not found`);
          return found as HTMLElement;
        },
        { label: `findByText(${String(matcher)})` },
      ),
    queryAllByRole: (role: string): HTMLElement[] => all(ROLE_SELECTORS[role] ?? `[role="${role}"]`),
    getByTitle: (title: string): HTMLElement => one(`[title="${title.replace(/"/g, '\\"')}"]`, `title="${title}"`),
    container,
  };
  return queries;
}

export const screen = new Proxy({} as ReturnType<typeof within>, {
  get(_target, key) {
    const api = within(document.body);
    const value = api[key as keyof typeof api];
    return typeof value === 'function' ? value.bind(api) : value;
  },
});

function dispatchFireEvent(element: Element, type: string, init: Record<string, unknown> = {}): boolean {
  const Constructor: new (name: string, init?: EventInit) => Event = type.startsWith('key')
    ? KeyboardEvent
    : type.startsWith('mouse') || type === 'click'
      ? MouseEvent
      : Event;
  const { target, ...rest } = init;
  if (target && typeof target === 'object') setNativeValue(element as HTMLElement, String((target as { value?: unknown }).value ?? ''), false);
  return element.dispatchEvent(new Constructor(type, { bubbles: true, cancelable: true, ...rest } as EventInit));
}

export const fireEvent = Object.assign(
  (element: Element, type: string, init?: Record<string, unknown>): boolean => dispatchFireEvent(element, type, init),
  {
    click: (element: Element): boolean => dispatchFireEvent(element, 'click'),
    input: (element: Element, init?: Record<string, unknown>): boolean => dispatchFireEvent(element, 'input', init),
    change: (element: Element, init?: Record<string, unknown>): boolean => dispatchFireEvent(element, 'change', init),
    keyDown: (element: Element, init?: Record<string, unknown>): boolean => dispatchFireEvent(element, 'keydown', init),
    keyUp: (element: Element, init?: Record<string, unknown>): boolean => dispatchFireEvent(element, 'keyup', init),
    submit: (element: Element, init?: Record<string, unknown>): boolean => dispatchFireEvent(element, 'submit', init),
  },
);

export async function waitFor<T>(
  callback: () => T | Promise<T>,
  options: { timeout?: number; interval?: number; label?: string } = {},
): Promise<T> {
  const timeout = options.timeout ?? 1000;
  const interval = options.interval ?? 50;
  const deadline = Date.now() + timeout;
  let lastError: unknown;
  for (;;) {
    try {
      return await callback();
    } catch (error) {
      lastError = error;
    }
    if (Date.now() >= deadline) {
      throw lastError instanceof Error
        ? lastError
        : new Error(`${options.label ?? 'waitFor'} timed out after ${timeout}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

export function spyOn<T extends object, K extends keyof T>(object: T, key: K): SpyFn {
  const original = object[key] as unknown;
  if (typeof original !== 'function') fail(`spyOn: ${String(key)} is not a function`);
  const spy = createSpy((...args: unknown[]) => (original as AnyFn).apply(object, args));
  Object.defineProperty(object, key, { configurable: true, writable: true, value: spy });
  return spy;
}
