import { Checkbox } from '../../components/ui/checkbox';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'shadcn/checkbox',
  title: 'Checkbox',
  component: Checkbox,
  tags: ['shadcn', 'form'],
  height: 64,
  variants: [
    { id: 'unchecked', label: 'Unchecked', props: { 'aria-label': 'Agree' } },
    { id: 'checked', label: 'Checked', props: { 'aria-label': 'Agree', defaultChecked: true } },
    { id: 'indeterminate', label: 'Indeterminate', props: { 'aria-label': 'Agree', checked: 'indeterminate' } },
    { id: 'disabled', label: 'Disabled', props: { 'aria-label': 'Agree', defaultChecked: true, disabled: true } },
  ],
});