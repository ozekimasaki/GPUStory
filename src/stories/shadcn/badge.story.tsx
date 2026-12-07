import { Badge } from '../../components/ui/badge';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'shadcn/badge',
  title: 'Badge',
  component: Badge,
  tags: ['shadcn', 'feedback'],
  height: 64,
  variants: [
    { id: 'default', label: 'Default', props: { children: 'New' } },
    { id: 'secondary', label: 'Secondary', props: { variant: 'secondary', children: 'Beta' } },
    { id: 'destructive', label: 'Destructive', props: { variant: 'destructive', children: 'Failed' } },
    { id: 'outline', label: 'Outline', props: { variant: 'outline', children: 'Draft' } },
  ],
});