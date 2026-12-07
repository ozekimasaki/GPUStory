import { Slider } from 'glisse';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'glisse/slider',
  title: 'Slider',
  component: Slider,
  tags: ['glisse', 'form'],
  height: 72,
  render: (props) => (
    <div style={{ width: '100%' }}>
      <Slider {...props} />
    </div>
  ),
  variants: [
    { id: 'mid', label: 'Mid', props: { 'aria-label': 'Volume', defaultValue: 50 } },
    { id: 'min', label: 'Min', props: { 'aria-label': 'Volume', defaultValue: 0 } },
    { id: 'max', label: 'Max', props: { 'aria-label': 'Volume', defaultValue: 100 } },
    { id: 'disabled', label: 'Disabled', props: { 'aria-label': 'Volume', defaultValue: 40, disabled: true } },
    { id: 'steps', label: 'Steps', props: { 'aria-label': 'Volume', defaultValue: 60, step: 10 } },
  ],
});