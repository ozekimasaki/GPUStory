import type { MainConfigInput } from './config.ts';

export type { MainConfigInput, RefConfig } from './config.ts';

/** `.storybook/main.ts` を型付けするだけのヘルパー（Storybook と同じ形）。 */
export function defineMain(config: MainConfigInput): MainConfigInput {
  return config;
}