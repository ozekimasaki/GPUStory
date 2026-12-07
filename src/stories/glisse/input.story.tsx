import { Input } from 'glisse';
import { Search } from 'lucide-react';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'glisse/input',
  title: 'Input',
  component: Input,
  tags: ['glisse', 'form'],
  height: 72,
  render: (props) => (
    <div style={{ width: '100%' }}>
      <Input {...props} />
    </div>
  ),
  variants: [
    { id: 'default', label: 'Default', props: { 'aria-label': 'Email', placeholder: 'Email' } },
    { id: 'icon', label: 'Icon', props: { 'aria-label': 'Search', icon: <Search />, placeholder: 'Search', clearable: true } },
    { id: 'value', label: 'With value', props: { 'aria-label': 'Name', defaultValue: 'Ada Lovelace' } },
    { id: 'disabled', label: 'Disabled', props: { 'aria-label': 'Email', placeholder: 'Email', disabled: true } },
  ],
});