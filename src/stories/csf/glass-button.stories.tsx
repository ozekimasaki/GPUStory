import type { ReactNode } from 'react';
import { Button } from 'glisse';
import { Plus } from 'lucide-react';

// CSF3 デモ: Storybook の default export + named export オブジェクト形式。
// Storybook 型パッケージには依存しない（このリポジトリだけで型チェックが通る）。
const meta = {
  title: 'CSF/Glass Button',
  component: Button,
  tags: ['csf-demo'],
  args: { variant: 'glass' },
  argTypes: {
    variant: { control: 'select', options: ['glass', 'filled'] },
    children: { control: 'text' },
  },
  decorators: [
    (Story: () => ReactNode) => (
      <div
        data-storybook-decorator="glass-button"
        style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', padding: 12 }}
      >
        <Story />
      </div>
    ),
  ],
  parameters: {
    storycanvas: { height: 96, widths: [375, 768], themes: ['light', 'dark'] },
  },
  excludeStories: ['sharedArgs'],
};

export default meta;

// excludeStories によりストーリーとして展開されないヘルパー
export const sharedArgs = { children: 'Continue' };

export const Glass = { args: { ...sharedArgs } };

export const Filled = { name: 'Filled', args: { variant: 'filled', children: 'Save changes' } };

export const WithIcon = {
  args: { icon: <Plus />, 'aria-label': 'Add item' },
  parameters: { storycanvas: { height: 104 } },
};

export const CustomRender = {
  args: { variant: 'filled', size: 'lg' as const },
  render: (args: { variant: 'filled'; size: 'lg' }) => (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <Button {...args}>Deploy</Button>
      <Button variant="glass">Cancel</Button>
    </div>
  ),
};
