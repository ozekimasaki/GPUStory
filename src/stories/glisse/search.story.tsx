import { SearchField } from 'glisse';
import { defineStory } from '../defineStory';

export const meta = defineStory({
  id: 'glisse/search',
  title: 'SearchField',
  component: SearchField,
  tags: ['glisse', 'form'],
  height: 72,
  render: (props) => (
    <div style={{ width: '100%' }}>
      <SearchField {...props} />
    </div>
  ),
  variants: [
    { id: 'empty', label: 'Empty', props: { 'aria-label': 'Search' } },
    { id: 'value', label: 'With value', props: { 'aria-label': 'Search', defaultValue: 'liquid glass' } },
    { id: 'no-clear', label: 'No clear', props: { 'aria-label': 'Search', defaultValue: 'query', clearable: false } },
    { id: 'size-sm', label: 'Small', props: { size: 'sm', 'aria-label': 'Search' } },
  ],
});