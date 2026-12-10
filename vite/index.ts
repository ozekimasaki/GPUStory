import type { Plugin } from 'vite';
import { baselinePlugin } from './baselines';
import { agentPlugin } from './agent';
import { aiPlugin } from './ai';
import { defaultWorkspaceState } from './flags';
import { workspacePlugin } from './workspace';

export interface StorycanvasPluginOptions {
  baselinesDir?: string;
  agentDir?: string;
  marksDir?: string;
}

export function storycanvasPlugin(opts: StorycanvasPluginOptions = {}): Plugin[] {
  const state = defaultWorkspaceState();
  return [
    baselinePlugin({ dir: opts.baselinesDir }),
    agentPlugin({
      dir: opts.agentDir,
      marksDir: opts.marksDir,
      acceptKind(kind) {
        if (kind !== 'eval') return null;
        if (!state.flags.evalPage) return 'eval_page は無効です（STORYCANVAS_ALLOW_EVAL_PAGE=1）';
        if (!state.pageCaps || !state.pageCaps.kinds.includes('eval')) return '接続中のページが eval に対応していません（リロードしてください）';
        return null;
      },
    }),
    aiPlugin(),
    workspacePlugin(state),
  ];
}
