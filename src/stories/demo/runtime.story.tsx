import { useArgs } from 'storybook/preview-api';
import { defineStory } from '../defineStory';

interface CounterProps {
  count?: number;
  label?: string;
}

// storybook/preview-api の alias と useArgs の runtime 反映を実データで確認する。
function Counter(args: CounterProps) {
  const [runtimeArgs, updateArgs] = useArgs();
  const count = Number(runtimeArgs.count ?? args.count ?? 0);
  const label = String(runtimeArgs.label ?? args.label ?? 'Count');
  return (
    <button
      type="button"
      data-runtime-counter=""
      onClick={() => updateArgs({ count: count + 1 })}
      style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid currentColor', background: 'transparent' }}
    >
      {`${label}: ${count}`}
    </button>
  );
}

export const meta = defineStory<CounterProps>({
  id: 'runtime/args-counter',
  title: 'Runtime Args Counter',
  component: Counter,
  tags: ['runtime-demo'],
  height: 64,
  widths: [375],
  themes: ['light'],
  locales: ['ja'],
  args: { count: 0, label: 'Count' },
  argTypes: {
    count: { control: 'number', description: 'Runtime counter' },
    label: { control: 'text' },
  },
  variants: [{ id: 'interactive', label: 'Interactive', props: { count: 0, label: 'Count' } }],
});
