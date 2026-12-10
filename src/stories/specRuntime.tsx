import { createContext, createElement, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { evalWhen } from '../scaffold/expr.ts';
import type { StateRecord } from '../scaffold/expr.ts';
import type { ActionInput, MarkupAttrValue, MarkupNode, StateScalar } from '../scaffold/spec.ts';

const ATTR_ALIASES: Record<string, string> = { class: 'className', for: 'htmlFor' };
const EMPTY_STATE: StateRecord = {};
const FETCH_TIMEOUT_MS = 5000;
const FETCH_MAX_CHARS = 64 * 1024;

export interface StoryRuntime {
  state: Record<string, StateScalar>;
  run(actions: readonly ActionInput[]): void;
}

const RuntimeContext = createContext<StoryRuntime | null>(null);

function styleObject(style: Record<string, string | number> | undefined): Record<string, string | number> | undefined {
  if (!style) return undefined;
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(style)) {
    // JSON spec は kebab-case も許すため camelCase へ寄せる（`--custom-prop` はそのまま）。
    out[key.startsWith('--') ? key : key.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())] = value;
  }
  return out;
}

function attrsOf(node: MarkupNode): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const [raw, value] of Object.entries(node.attrs ?? {})) {
    props[ATTR_ALIASES[raw] ?? raw] = value satisfies MarkupAttrValue;
  }
  const style = styleObject(node.style);
  if (style && Object.keys(style).length > 0) props.style = style;
  return props;
}

function childrenOf(node: MarkupNode, state: StateRecord): ReactNode[] {
  const out: ReactNode[] = [];
  const text = node.bind ? String(state[node.bind] ?? '') : node.text;
  if (text) out.push(text);
  for (const [i, child] of (node.children ?? []).entries()) {
    out.push(createElement(SpecNode, { key: `${child.tag}-${i}`, node: child }));
  }
  return out;
}

function SpecNode({ node }: { node: MarkupNode }): ReactNode {
  const runtime = useContext(RuntimeContext);
  const state = runtime?.state ?? EMPTY_STATE;
  if (node.when && !evalWhen(node.when, state)) return null;
  const children = childrenOf(node, state);
  const props: Record<string, unknown> = attrsOf(node);
  if (children.length) props.children = children;
  const click = node.on?.click;
  const submit = node.on?.submit;
  if (runtime && click) {
    props.onClick = () => runtime.run(click);
    props.style = { ...((props.style as Record<string, string | number> | undefined) ?? {}), cursor: 'pointer' };
  }
  if (runtime && submit) {
    props.onSubmit = (event: { preventDefault(): void }) => {
      event.preventDefault();
      runtime.run(submit);
    };
  }
  return createElement(node.tag, props);
}

/**
 * JSON story のランタイム。state を useState で保持し、許可済みアクションだけを実行する。
 * fetch は同一オリジン / 許可 origin に限られ、5 秒・64K 文字で打ち切る。
 */
export function StoryRuntimeView({ markup, state }: { markup: MarkupNode; state?: Record<string, StateScalar> }) {
  const [values, setValues] = useState<Record<string, StateScalar>>(() => ({ ...(state ?? {}) }));
  const valuesRef = useRef(values);
  valuesRef.current = values;

  const run = useCallback((actions: readonly ActionInput[]) => {
    for (const action of actions) {
      if (action.type === 'set' && action.key) {
        const key = action.key;
        const value = action.value ?? null;
        setValues((prev) => ({ ...prev, [key]: value }));
      } else if (action.type === 'toggle' && action.key) {
        const key = action.key;
        setValues((prev) => ({ ...prev, [key]: !prev[key] }));
      } else if (action.type === 'copy') {
        const text = action.fromKey ? String(valuesRef.current[action.fromKey] ?? '') : (action.text ?? '');
        void navigator.clipboard?.writeText(text).catch(() => {});
      } else if (action.type === 'navigate' && action.url) {
        window.location.assign(action.url);
      } else if (action.type === 'fetch' && action.key && action.url) {
        const key = action.key;
        const errorKey = action.errorKey;
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
        void fetch(action.url, {
          method: action.method ?? 'GET',
          ...(action.method === 'POST'
            ? { headers: { 'content-type': 'application/json' }, body: action.body ?? '' }
            : {}),
          signal: controller.signal,
        })
          .then(async (response) => {
            const text = await response.text();
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return text.slice(0, FETCH_MAX_CHARS);
          })
          .then((text) => setValues((prev) => ({ ...prev, [key]: text })))
          .catch(() => {
            if (errorKey) setValues((prev) => ({ ...prev, [errorKey]: 'error' }));
          })
          .finally(() => window.clearTimeout(timer));
      }
    }
  }, []);

  const runtime = useMemo<StoryRuntime>(() => ({ state: values, run }), [values, run]);
  return <RuntimeContext.Provider value={runtime}>{createElement(SpecNode, { node: markup })}</RuntimeContext.Provider>;
}

/** JSON spec の markup を React 要素へ。state を渡すとランタイム（when / on）が有効になる。 */
export function renderMarkup(node: MarkupNode, state?: Record<string, StateScalar>): ReactNode {
  return state ? createElement(StoryRuntimeView, { markup: node, state }) : createElement(SpecNode, { node });
}
