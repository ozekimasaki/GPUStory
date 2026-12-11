import { createElement, type ComponentType, type ReactNode } from 'react';
import type { StoryContext, StoryDecorator, StoryMeta, VariantSpec } from './types';

export function renderStory<P>(
  meta: StoryMeta<P>,
  variant: VariantSpec<P>,
  args: Record<string, unknown>,
  context: StoryContext,
  decorators: readonly StoryDecorator[],
): ReactNode {
  const story = (): ReactNode => {
    if (variant.render) return variant.render(args as P, context);
    if (meta.render) return meta.render(args as P, context);
    if (meta.component) return createElement(meta.component as ComponentType<Record<string, unknown>>, args);
    return null;
  };

  let element: () => ReactNode = story;
  for (let i = decorators.length - 1; i >= 0; i -= 1) {
    const decorator = decorators[i];
    const inner = element;
    element = () => decorator(() => inner(), context);
  }
  return createElement(element);
}
