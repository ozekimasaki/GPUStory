import { Menu } from 'glisse';
import { Copy, Pencil, Share, Trash } from 'lucide-react';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'glisse/menu',
  title: 'Menu',
  component: Menu,
  tags: ['glisse', 'action'],
  height: 72,
  variants: [
    {
      id: 'basic',
      label: 'Basic',
      props: {
        'aria-label': 'Actions',
        items: [{ label: 'Rename' }, { label: 'Duplicate' }, 'separator', { label: 'Delete', destructive: true }],
      },
    },
    {
      id: 'icons',
      label: 'Icons',
      props: {
        'aria-label': 'Actions',
        items: [
          { label: 'Edit', icon: <Pencil /> },
          { label: 'Copy', icon: <Copy /> },
          { label: 'Share', icon: <Share /> },
          'separator',
          { label: 'Delete', icon: <Trash />, destructive: true },
        ],
      },
    },
    {
      id: 'disabled',
      label: 'Disabled item',
      props: {
        'aria-label': 'Actions',
        items: [{ label: 'Rename' }, { label: 'Export', disabled: true }, { label: 'Delete', destructive: true }],
      },
    },
    {
      id: 'align-start',
      label: 'Align start',
      props: {
        align: 'start',
        'aria-label': 'Actions',
        items: [{ label: 'Rename' }, { label: 'Duplicate' }],
      },
    },
  ],
});