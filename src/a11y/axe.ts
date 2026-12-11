import type { AxeResults, RunOptions } from 'axe-core';

export interface A11yNode {
  target: string[];
  html: string;
  failureSummary: string | null;
}

export interface A11yViolation {
  id: string;
  impact: string | null;
  help: string;
  description: string;
  helpUrl: string;
  nodes: A11yNode[];
}

export interface A11yReport {
  storyId: string;
  at: string;
  engine: string;
  tests: number;
  passes: number;
  incomplete: number;
  violations: A11yViolation[];
}

export interface A11yParameters {
  /** true で自動チェックを止める。 */
  disable?: boolean;
  /** 手動確認の story。自動実行はせず、パネルに表示だけ残す。 */
  manual?: boolean;
  /** axe.run の設定。 */
  config?: RunOptions;
}

type AxeModule = { run: (context: unknown, options?: RunOptions) => Promise<AxeResults> } & Partial<AxeResults>;

let axePromise: Promise<AxeModule> | null = null;

/** axe-core はブラウザ DOM 上でだけ動かす。Node 単体で実行したとは扱わない。 */
export function loadAxe(): Promise<AxeModule> {
  axePromise ??= import('axe-core').then((module) => {
    const candidate = module as unknown as { default?: AxeModule } & AxeModule;
    return (candidate.default ?? candidate) as AxeModule;
  });
  return axePromise;
}

export async function runAxeOn(contexts: Element[], options?: RunOptions): Promise<AxeResults> {
  const axe = await loadAxe();
  if (typeof document === 'undefined') throw new Error('axe-core はブラウザでのみ実行できます');
  return axe.run(contexts.length === 1 ? contexts[0] : contexts, options);
}

export function toReport(storyId: string, results: AxeResults): A11yReport {
  return {
    storyId,
    at: new Date().toISOString(),
    engine: `axe-core ${results.testEngine?.version ?? ''}`.trim(),
    tests: results.passes.length + results.violations.length + results.incomplete.length,
    passes: results.passes.length,
    incomplete: results.incomplete.length,
    violations: results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact ?? null,
      help: violation.help,
      description: violation.description,
      helpUrl: violation.helpUrl,
      nodes: violation.nodes.map((node) => ({
        target: node.target.map(String),
        html: node.html,
        failureSummary: node.failureSummary ?? null,
      })),
    })),
  };
}