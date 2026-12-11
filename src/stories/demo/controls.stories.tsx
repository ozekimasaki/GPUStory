import { fn } from 'storybook/test';

interface ControlLabProps {
  enabled: boolean;
  label: string;
  count: number;
  level: number;
  variant: 'primary' | 'secondary' | 'danger';
  size: 'sm' | 'md' | 'lg';
  flags: string[];
  tone: string;
  due: Date | string;
  config: Record<string, unknown>;
  upload?: File;
  advanced: boolean;
  advancedNote: string;
  hiddenNote: string;
  mapped: string;
  onClick?: (...args: unknown[]) => void;
  onPing?: (...args: unknown[]) => void;
}

function ControlLab(props: ControlLabProps) {
  const due =
    props.due instanceof Date
      ? `${props.due.getFullYear()}-${String(props.due.getMonth() + 1).padStart(2, '0')}-${String(
          props.due.getDate(),
        ).padStart(2, '0')}`
      : String(props.due ?? '').slice(0, 10);
  return (
    <div
      data-controls-demo=""
      style={{ display: 'grid', gap: 6, padding: 16, font: '13px/1.4 system-ui, sans-serif', background: '#fff', color: '#111' }}
    >
      <span data-control-value="enabled">{String(!!props.enabled)}</span>
      <span data-control-value="label">{props.label}</span>
      <span data-control-value="count">{String(props.count)}</span>
      <span data-control-value="level">{String(props.level)}</span>
      <span data-control-value="variant">{props.variant}</span>
      <span data-control-value="size">{props.size}</span>
      <span data-control-value="flags">{(props.flags ?? []).join(',')}</span>
      <span data-control-value="tone">{props.tone}</span>
      <span data-control-value="due">{due}</span>
      <span data-control-value="config">{JSON.stringify(props.config ?? {})}</span>
      <span data-control-value="upload">{props.upload instanceof File ? props.upload.name : 'none'}</span>
      <span data-control-value="advancedNote">{props.advanced ? props.advancedNote : '-'}</span>
      <span data-control-value="mapped">{props.mapped}</span>
      <span data-control-value="hiddenNote">{props.hiddenNote}</span>
      <button type="button" data-controls-trigger="" onClick={() => props.onClick?.('alpha', 2)}>
        Trigger
      </button>
      <button type="button" data-controls-ping="" onClick={() => props.onPing?.('pong')}>
        Ping
      </button>
    </div>
  );
}

const meta = {
  title: 'Demo/Controls Lab',
  component: ControlLab,
  tags: ['controls-demo'],
  parameters: {
    storycanvas: { height: 280, widths: [375], themes: ['light'], locales: ['ja'] },
  },
  args: {
    enabled: true,
    label: 'Hello',
    count: 3,
    level: 40,
    variant: 'primary',
    size: 'md',
    flags: ['alpha'],
    tone: '#2563eb',
    due: new Date('2026-01-15T00:00:00'),
    config: { mode: 'a', nested: { n: 1 } },
    advanced: false,
    advancedNote: 'advanced on',
    hiddenNote: 'hidden',
    mapped: '1st',
  },
  argTypes: {
    enabled: { control: 'boolean', name: '有効', description: 'boolean control', table: { category: '表示' } },
    label: { control: 'text', table: { category: '表示' } },
    count: { control: { type: 'number', min: 0, max: 20, step: 1 }, table: { category: '数値' } },
    level: {
      control: { type: 'range', min: 0, max: 100, step: 5 },
      table: { category: '数値', defaultValue: { summary: '0–100' } },
    },
    variant: {
      control: 'select',
      options: ['primary', 'secondary', 'danger'],
      labels: { primary: 'Primary', secondary: 'Secondary', danger: '危険' },
      table: { category: '選択' },
    },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'], table: { category: '選択' } },
    flags: { control: 'inline-check', options: ['alpha', 'beta', 'gamma'], table: { category: '選択' } },
    mapped: {
      control: 'select',
      options: ['one', 'two'],
      mapping: { one: '1st', two: '2nd' },
      table: { category: '選択', disable: true },
    },
    tone: { control: 'color', table: { category: 'その他' } },
    due: { control: 'date', table: { category: 'その他' } },
    config: { control: 'object', table: { category: 'その他' } },
    upload: { control: 'file', table: { category: 'その他' } },
    advanced: { control: 'boolean', table: { category: '条件' } },
    advancedNote: { control: 'text', if: { arg: 'advanced', truthy: true }, table: { category: '条件' } },
    hiddenNote: { control: 'text', table: { category: '条件', disable: true } },
    onClick: { action: 'clicked' },
  },
};

export default meta;

export const Playground = {
  name: 'Playground',
  args: {},
};

export const Mapped = {
  name: 'Mapped Surface',
  args: { variant: 'secondary' },
};

export const RegexActions = {
  name: 'Regex Actions',
  args: { onPing: undefined, onClick: fn((...args) => void args) },
  parameters: { actions: { argTypesRegex: '^on[A-Z].*' } },
};
