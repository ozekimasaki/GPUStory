import type { Plugin } from 'vite';
import { baselinePlugin } from './baselines';
import { agentPlugin } from './agent';
import { aiPlugin } from './ai';

export interface StorycanvasPluginOptions {
  baselinesDir?: string;
  agentDir?: string;
  marksDir?: string;
  storiesDir?: string;
}

export function storycanvasPlugin(opts: StorycanvasPluginOptions = {}): Plugin[] {
  return [
    baselinePlugin({ dir: opts.baselinesDir }),
    agentPlugin({ dir: opts.agentDir, marksDir: opts.marksDir }),
    aiPlugin({ storiesDir: opts.storiesDir }),
  ];
}
