import type { ComponentType, ReactNode } from 'react';
import type { Rect } from '../canvas/adapter';

export type Theme = 'light' | 'dark';
export type Backdrop = 'gradient' | 'image';

export interface VariantSpec<P> {
  id: string;
  label: string;
  props: P;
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
  /** エクスポートに載せる説明（CSF の parameters.docs.description.component など）。 */
  description?: string;
  /** エクスポートに載せるソースの相対パス。 */
  sourcePath?: string;
  render?: (props: P, ctx: StoryContext) => ReactNode;
}

export interface StoryInstance {
  key: string;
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
