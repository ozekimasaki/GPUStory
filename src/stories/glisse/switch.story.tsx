import { Switch } from 'glisse';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'glisse/switch',
  title: 'Switch',
  component: Switch,
  tags: ['glisse', 'form'],
  height: 64,
  variants: [
    { id: 'on', label: 'On', props: { 'aria-label': 'Wi-Fi', defaultChecked: true } },
    { id: 'off', label: 'Off', props: { 'aria-label': 'Wi-Fi' } },
    { id: 'disabled-on', label: 'Disabled on', props: { 'aria-label': 'Wi-Fi', defaultChecked: true, disabled: true } },
    { id: 'disabled-off', label: 'Disabled off', props: { 'aria-label': 'Wi-Fi', disabled: true } },
  ],
});