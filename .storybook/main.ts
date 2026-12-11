import { defineMain } from '../src/storybook/main.ts';

// Storybook v8 と同じ形の main config。StoryCanvas が解釈するのは stories /
// staticDirs / refs / docs.autodocs / base / viteFinal。
export default defineMain({
  stories: ['../src/stories/**/*.story.tsx', '../src/stories/**/*.stories.tsx'],
  staticDirs: ['../public'],
  refs: {},
  docs: { autodocs: 'tag' },
  viteFinal: async (config) => config,
});