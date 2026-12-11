import type { PreviewAnnotations } from '../src/stories/previewAnnotations';

// StoryCanvas の既定 preview。initialGlobals と globalTypes の合成を実データで確認する。
const preview: PreviewAnnotations = {
  parameters: {
    storybook: { phase: 1 },
  },
  globalTypes: {
    accent: {
      name: 'Accent',
      description: 'StoryCanvas preview global',
      defaultValue: 'indigo',
      toolbar: {
        title: 'Accent',
        items: [
          { value: 'indigo', title: 'Indigo' },
          { value: 'teal', title: 'Teal' },
        ],
      },
    },
  },
  initialGlobals: {
    accent: 'teal',
    storybookPhase: 'phase1',
  },
};

export default preview;
