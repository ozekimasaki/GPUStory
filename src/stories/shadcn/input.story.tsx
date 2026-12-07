import { Input } from '../../components/ui/input';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'shadcn/input',
  title: 'Input',
  component: Input,
  tags: ['shadcn', 'form'],
  height: 72,
  render: (props) => (
    <div style={{ width: '100%' }}>
      <Input {...props} />
    </div>
  ),
  variants: [
    { id: 'default', label: 'Default', props: { 'aria-label': 'Email', placeholder: 'Email', type: 'email' } },
    { id: 'value', label: 'With value', props: { 'aria-label': 'Name', defaultValue: 'Ada Lovelace' } },
    { id: 'invalid', label: 'Invalid', props: { 'aria-label': 'Email', defaultValue: 'not-an-email', 'aria-invalid': true } },
    { id: 'disabled', label: 'Disabled', props: { 'aria-label': 'Email', placeholder: 'Email', disabled: true } },
  ],
});