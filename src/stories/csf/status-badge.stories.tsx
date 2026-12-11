import type { ReactNode } from 'react';
import { Badge } from '../../components/ui/badge';

// CSF2 デモ: 関数 export + 付与プロパティ（args / storyName）形式。
const meta = {
  title: 'CSF/Status Badge',
  component: Badge,
  tags: ['csf-demo', 'autodocs'],
  args: { variant: 'default' },
  parameters: { storycanvas: { height: 64 } },
};

export default meta;

export const Default = Object.assign((args: { variant?: 'default' | 'secondary' | 'destructive' | 'outline'; children?: ReactNode }) => <Badge {...args} />, {
  args: { children: 'New' },
});

export const Secondary = { args: { variant: 'secondary', children: 'Draft' } };

export const Outline = { name: 'Outline (custom name)', args: { variant: 'outline', children: 'Outline' } };

export const Destructive = Object.assign(
  (args: { children?: ReactNode }) => <Badge variant="destructive">{args.children}</Badge>,
  { args: { children: 'Failed' }, storyName: 'Destructive (storyName)' },
);
