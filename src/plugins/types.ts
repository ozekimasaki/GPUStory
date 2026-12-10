import type { ComponentType, ReactNode } from 'react';
import type { GpuCanvas, Layer, Point, Rect } from '../canvas/adapter';
import type { MatrixLayout } from '../matrix/layout';
import type { BaselineMeta } from '../../vite/baselines';
import type { MarkRecord } from '../../vite/agent';
import type { BenchResult } from '../measure/bench';
import type { BaselineCompareResult } from '../measure/baselines';
import type { VrtResult } from '../measure/vrt';
import type { FilmstripState } from '../shell/useFilmstrip';
import type { StorySummary } from '../stories/types';
import type { ExtraInstanceSpec } from '../ai/extra';

export type PluginIcon = ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' | 'false' }>;

export interface MarkInput {
  kind: MarkRecord['kind'];
  text?: string;
  toId?: string;
  /** 省略時は選択中の要素。`null` を渡すとビュー中央に置く。 */
  target?: Element | Point | null;
}

/** ホスト（App）が_plugins へ渡す操作。プラグインはこれ以外の経路でキャンバスを触らない。 */
export interface PluginActions {
  fit(): void;
  setQuery(query: string): void;
  toggleTag(tag: string): void;
  setTags(tags: string[]): void;
  openPanel(id: string): void;
  closePanel(id: string): void;
  togglePanel(id: string): void;
  keyOfNode(el: Element): string | null;
  selectLayer(layer: Layer): void;
  selectKeys(keys: readonly string[]): number;
  clearSelection(): void;
  drillTo(index: number): void;
  getCellRect(key: string): Rect | null;
  moveCell(key: string, rect: Rect): void;
  focusCell(key: string): void;
  runBench(): void;
  runVrt(count?: number): void;
  saveBaselines(label: string): void;
  compareBaselines(label: string): void;
  deleteBaseline(id: string): void;
  refreshBaselines(): void;
  startFilm(): void;
  stopFilm(): void;
  clearFilm(): void;
  addMark(input: MarkInput): Promise<MarkRecord | null>;
  removeMark(id: string): Promise<boolean>;
  setMarkResolved(id: string, resolved: boolean): Promise<boolean>;
  addExtraInstances(spec: Omit<ExtraInstanceSpec, 'id' | 'createdAt'>): number;
  clearExtraInstances(): void;
}

export interface PluginContext {
  canvas: GpuCanvas | null;
  mode: 'gpu' | 'dom';
  busy: boolean;
  zoom: number;
  query: string;
  tags: readonly string[];
  activeTags: readonly string[];
  layout: MatrixLayout;
  selection: readonly Layer[];
  selectionKey: string | null;
  drillPath: readonly Element[];
  openIds: ReadonlySet<string>;
  bench: BenchResult | null;
  vrt: VrtResult | null;
  baselines: readonly BaselineMeta[];
  baselineResult: BaselineCompareResult | null;
  film: FilmstripState;
  canRecordFilm: boolean;
  marks: readonly MarkRecord[];
  extraInstances: readonly ExtraInstanceSpec[];
  /** 登録済み story の要約。描画関数は含まない。 */
  stories: readonly StorySummary[];
  actions: PluginActions;
}

export interface StorycanvasPlugin {
  id: string;
  title: string;
  icon?: PluginIcon;
  /** パネルを置く側。render を持つプラグインだけが使う。 */
  placement?: 'right' | 'left';
  order?: number;
  /** Toolbar ボタン押下時の動作。既定はパネルの開閉。 */
  onActivate?(ctx: PluginContext): void;
  /** パネル本体。省略するとボタンだけのプラグインになる。 */
  render?(ctx: PluginContext): ReactNode;
}
