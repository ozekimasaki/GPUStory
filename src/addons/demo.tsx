import { useState, type ReactNode } from 'react';
import { addons, types } from '../stories/addonStore.ts';
import { applyAddonPreset } from '../stories/addons';
import { useAddonState, useChannel, useStorybookState } from '../stories/addonHooks';

export const DEMO_PING = 'sc/addons/ping';

function DemoPanel({ storyId }: { storyId: string | null }) {
  const state = useStorybookState();
  const [pings, setPings] = useState(0);
  const [count, setCount] = useAddonState('demo/count', 0);
  useChannel({ [DEMO_PING]: () => setPings((n) => n + 1) });
  return (
    <div data-testid="addon-panel-demo" className="flex h-full flex-col gap-2 overflow-auto p-3 text-xs">
      <p>
        story: <code data-testid="addon-demo-story">{storyId ?? state.storyId ?? 'none'}</code>
      </p>
      <p>
        viewMode: <span data-testid="addon-demo-mode">{state.viewMode}</span>
      </p>
      <p>
        pings: <span data-testid="addon-demo-ping">{pings}</span>
      </p>
      <p>
        state: <span data-testid="addon-demo-count">{count}</span>
      </p>
      <button
        type="button"
        data-testid="addon-demo-increment"
        onClick={() => setCount((n) => n + 1)}
        className="w-fit rounded border border-border px-2 py-1"
      >
        increment
      </button>
    </div>
  );
}

function DemoTool() {
  const emit = useChannel({});
  return (
    <button
      type="button"
      data-testid="addon-tool-demo"
      onClick={() => emit(DEMO_PING, { from: 'tool' })}
      className="flex h-7 shrink-0 items-center rounded-md border px-2.5 text-xs font-medium hover:bg-[light-dark(#f4f4f5,#27272a)]"
      style={{ borderColor: 'light-dark(#e4e4e7,#27272a)' }}
    >
      Demo
    </button>
  );
}

function PresetPanel() {
  return (
    <div data-testid="addon-panel-preset" className="p-3 text-xs">
      preset addon panel
    </div>
  );
}

function demoDecorator(Story: () => ReactNode) {
  return <div data-addon-decorator="demo">{Story()}</div>;
}

// 独自 addon の panel / toolbar / decorator / parameters を実データで載せる。
addons.register('demo/addon', (api) => {
  api.add('demo/panel', {
    title: 'Demo',
    type: types.PANEL,
    order: 10,
    render: ({ storyId }) => <DemoPanel storyId={storyId} />,
  });
  api.add('demo/tool', {
    title: 'Demo tool',
    type: types.TOOL,
    order: 10,
    render: () => <DemoTool />,
  });
  api.addDecorator(demoDecorator);
  api.addParameters({ demo: { label: 'Demo parameter' } });
});

// preset 変換の実証。npm パッケージ名は解決しないため skipped に残る。
applyAddonPreset({
  id: 'demo/preset',
  parameters: { demo: { preset: true } },
  addons: [
    {
      id: 'demo/preset-addon',
      title: 'Preset',
      panel: { title: 'Preset', render: () => <PresetPanel /> },
    },
    '@storybook/addon-viewport',
  ],
});
