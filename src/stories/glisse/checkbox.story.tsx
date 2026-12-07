import { Checkbox } from 'glisse';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'glisse/checkbox',
  title: 'Checkbox',
  component: Checkbox,
  tags: ['glisse', 'form'],
  height: 64,
  variants: [
    { id: 'unchecked', label: 'Unchecked', props: { 'aria-label': 'Agree' } },
    { id: 'checked', label: 'Checked', props: { 'aria-label': 'Agree', defaultChecked: true } },
    { id: 'indeterminate', label: 'Indeterminate', props: { 'aria-label': 'Agree', indeterminate: true } },
    { id: 'disabled', label: 'Disabled', props: { 'aria-label': 'Agree', defaultChecked: true, disabled: true } },
  ],
});