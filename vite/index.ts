import type { Plugin } from 'vite';
import { ERROR_CODES } from '../src/core/errors.ts';
import { baselinePlugin } from './baselines';
import { agentPlugin } from './agent';
import { aiPlugin } from './ai';
import { defaultWorkspaceState } from './flags';
import { workspacePlugin } from './workspace';
import { docgenPlugin } from './docgen';
import { mainConfigPlugin } from './mainConfig';
import { originGuardPlugin } from './origin-guard.ts';
import type { NormalizedMainConfig } from '../src/storybook/config.ts';

export interface StorycanvasPluginOptions {
  baselinesDir?: string;
  agentDir?: string;
  marksDir?: string;
  mainConfig?: NormalizedMainConfig;
}

export function storycanvasPlugin(opts: StorycanvasPluginOptions = {}): Plugin[] {
  const state = defaultWorkspaceState();
  return [
    originGuardPlugin(state),
    ...(opts.mainConfig ? [mainConfigPlugin(opts.mainConfig)] : []),
    baselinePlugin({ dir: opts.baselinesDir }),
    agentPlugin({
      dir: opts.agentDir,
      marksDir: opts.marksDir,
      acceptKind(kind) {
        if (kind !== 'eval') return null;
        if (!state.flags.evalPage) {
          return { message: 'eval_page は無効です（STORYCANVAS_ALLOW_EVAL_PAGE=1）', code: ERROR_CODES.DISABLED };
        }
        if (!state.pageCaps || !state.pageCaps.kinds.includes('eval')) {
          return { message: '接続中のページが eval に対応していません（リロードしてください）', code: ERROR_CODES.DISABLED };
        }
        return null;
      },
    }),
    aiPlugin(),
    workspacePlugin(state),
    docgenPlugin(),
  ];
}
