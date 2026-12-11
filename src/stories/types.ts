import type { ComponentType, ReactNode } from 'react';
import type { Rect } from '../canvas/adapter';
import type { MarkupNode, StateScalar } from '../scaffold/spec.ts';

export type Theme = 'light' | 'dark';
export type Backdrop = 'gradient' | 'image';

/** JSON spec から来た story だけが持つ、DOM 無しで export するための素材。 */
export interface StaticStorySource {
  markup: MarkupNode;
  state?: Record<string, StateScalar>;
  /** 各 variant の markup（省略時は markup と同じ）。 */
  variants?: Record<string, MarkupNode>;
}

export type StoryParameters = Record<string, unknown>;
export type StoryGlobals = Record<string, unknown>;

/** Storybook の argType。表・control の詳細は P3 で使う。 */
export interface ArgType {
  name?: string;
  description?: string;
  control?: string | false | { type?: string; [key: string]: unknown };
  options?: readonly unknown[];
  labels?: Record<string, string>;
  defaultValue?: unknown;
  type?: string | { name?: string; required?: boolean; [key: string]: unknown };
  table?: Record<string, unknown>;
  mapping?: Record<string, unknown>;
  if?: Record<string, unknown>;
  [key: string]: unknown;
}

export type ArgTypes = Record<string, ArgType>;

export interface GlobalType {
  name?: string;
  description?: string;
  defaultValue?: unknown;
  toolbar?: {
    icon?: string;
    title?: string;
    items?: readonly { value: unknown; title?: string; icon?: string; [key: string]: unknown }[];
    dynamicTitle?: boolean;
    showName?: boolean;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export type GlobalTypes = Record<string, GlobalType>;

export type StoryDecorator = (Story: () => ReactNode, context: StoryContext) => ReactNode;
export type StoryLoader = (context: StoryContext) => unknown;
export type StoryLifecycleHook = (context: StoryContext) => void | Promise<void>;
export type StoryPlayFunction = (context: StoryContext) => void | Promise<void>;

export interface VariantSpec<P> {
  id: string;
  label: string;
  /** native 形式の引数。CSF では args と同じ値を持つ。 */
  props: P;
  args?: Record<string, unknown>;
  argTypes?: ArgTypes;
  parameters?: StoryParameters;
  globals?: StoryGlobals;
  decorators?: readonly StoryDecorator[];
  loaders?: readonly StoryLoader[];
  play?: StoryPlayFunction;
  beforeEach?: readonly StoryLifecycleHook[];
  afterEach?: readonly StoryLifecycleHook[];
  tags?: string[];
  height?: number;
  animated?: boolean;
  render?: (props: P, ctx: StoryContext) => ReactNode;
}

export interface StoryContext {
  theme: Theme;
  width: number;
  locale: string;
  instanceId: string;
  mutation?: number;
  /** Storybook 互換の追加フィールド。既存呼び出しは省略できる。 */
  id?: string;
  storyId?: string;
  variantId?: string;
  name?: string;
  kind?: string;
  args?: Record<string, unknown>;
  argTypes?: ArgTypes;
  globals?: StoryGlobals;
  parameters?: StoryParameters;
  viewMode?: 'story' | 'docs';
  loaded?: Record<string, unknown>;
  /** play の実行対象。Storybook の play context と同じく canvas 内の要素を指す。 */
  canvasElement?: HTMLElement | null;
  canvas?: unknown;
}

export interface StoryMeta<P = any> {
  id: string;
  title: string;
  component: ComponentType<P>;
  tags: string[];
  variants: readonly VariantSpec<P>[];
  height: number;
  heightAt?: Record<number, number>;
  widths?: readonly number[];
  themes?: readonly Theme[];
  locales?: readonly string[];
  backdrop?: Backdrop;
  args?: Record<string, unknown>;
  argTypes?: ArgTypes;
  parameters?: StoryParameters;
  globals?: StoryGlobals;
  decorators?: readonly StoryDecorator[];
  loaders?: readonly StoryLoader[];
  play?: StoryPlayFunction;
  beforeEach?: readonly StoryLifecycleHook[];
  afterEach?: readonly StoryLifecycleHook[];
  /** エクスポートに載せる説明（CSF の parameters.docs.description.component など）。 */
  description?: string;
  /** meta の tags['autodocs']。Docs エントリ生成に使う。 */
  autodocs?: boolean;
  /** エクスポートに載せるソースの相対パス。 */
  sourcePath?: string;
  /** DOM を描画しなくても export できる JSON story の素材。 */
  staticSource?: StaticStorySource;
  render?: (props: P, ctx: StoryContext) => ReactNode;
}

export interface StoryInstance {
  key: string;
  /** 軸（theme/width/locale）を含まない story キー。runtime の args 保存に使う。 */
  storyKey: string;
  storyId: string;
  variantId: string;
  theme: Theme;
  width: number;
  locale: string;
  rect: Rect;
  label: string;
  tags: string[];
  animated: boolean;
  bodyHeight: number;
  backdrop: Backdrop;
  args: Record<string, unknown>;
  argTypes: ArgTypes;
  globals: StoryGlobals;
  parameters: StoryParameters;
  decorators: readonly StoryDecorator[];
  loaders: readonly StoryLoader[];
  play?: StoryPlayFunction;
  beforeEach: readonly StoryLifecycleHook[];
  afterEach: readonly StoryLifecycleHook[];
  context: StoryContext;
  render: (ctx: StoryContext) => ReactNode;
}

export type ExpandedStory = Omit<StoryInstance, 'rect'>;

/** 一覧・選択ツールが返す、描画関数を含まない要約。 */
export interface StoryVariantSummary {
  id: string;
  label: string;
  height?: number;
  animated?: boolean;
  tags?: string[];
}

export interface StorySummary {
  id: string;
  title: string;
  tags: string[];
  height: number;
  variants: StoryVariantSummary[];
  widths?: readonly number[];
  themes?: readonly Theme[];
  locales?: readonly string[];
  backdrop?: Backdrop;
  description?: string;
  sourcePath?: string;
}
