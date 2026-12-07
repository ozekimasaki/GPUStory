import { Button } from 'glisse';
import { Plus } from 'lucide-react';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'glisse/button',
  title: 'Button',
  component: Button,
  tags: ['glisse', 'action'],
  height: 72,
  variants: [
    { id: 'glass', label: 'Glass', props: { children: 'Continue' } },
    { id: 'filled', label: 'Filled', props: { variant: 'filled', children: 'Continue' } },
    { id: 'destructive', label: 'Destructive', props: { destructive: true, children: 'Delete' } },
    { id: 'tint', label: 'Tint', props: { tint: '#e11d48', children: 'Tinted' } },
    { id: 'loading', label: 'Loading', props: { variant: 'filled', loading: true, children: 'Saving' }, animated: true },
    { id: 'icon', label: 'Icon', props: { icon: <Plus />, 'aria-label': 'Add' } },
    { id: 'disabled', label: 'Disabled', props: { disabled: true, children: 'Disabled' } },
    { id: 'size-lg', label: 'Large', props: { size: 'lg', variant: 'filled', children: 'Large' }, height: 80 },
  ],
});