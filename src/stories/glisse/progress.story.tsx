import { Progress } from 'glisse';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'glisse/progress',
  title: 'Progress',
  component: Progress,
  tags: ['glisse', 'feedback'],
  height: 64,
  render: (props) => (
    <div style={{ width: '100%' }}>
      <Progress {...props} />
    </div>
  ),
  variants: [
    { id: 'zero', label: 'Zero', props: { 'aria-label': 'Upload', value: 0 } },
    { id: 'partial', label: '40%', props: { 'aria-label': 'Upload', value: 0.4 } },
    { id: 'full', label: 'Full', props: { 'aria-label': 'Upload', value: 1 } },
    { id: 'percent', label: '60 / 100', props: { 'aria-label': 'Upload', value: 60, max: 100 } },
    { id: 'indeterminate', label: 'Indeterminate', props: { 'aria-label': 'Loading' }, animated: true },
  ],
});