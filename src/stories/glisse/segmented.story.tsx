import { SegmentedControl } from 'glisse';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'glisse/segmented',
  title: 'SegmentedControl',
  component: SegmentedControl,
  tags: ['glisse', 'form'],
  height: 72,
  variants: [
    {
      id: 'two',
      label: 'Two',
      props: {
        'aria-label': 'Range',
        defaultValue: 'day',
        items: [
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
        ],
      },
    },
    {
      id: 'three',
      label: 'Three',
      props: {
        'aria-label': 'Range',
        defaultValue: 'week',
        items: [
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
        ],
      },
    },
    {
      id: 'five',
      label: 'Five',
      props: {
        'aria-label': 'Range',
        defaultValue: 'w',
        items: ['M', 'T', 'W', 'T', 'F'].map((d, i) => ({ value: String(i), label: d })),
      },
    },
    {
      id: 'size-sm',
      label: 'Small',
      props: {
        size: 'sm',
        'aria-label': 'Range',
        defaultValue: 'day',
        items: [
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
        ],
      },
    },
  ],
});