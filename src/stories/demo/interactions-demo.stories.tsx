import type { ReactNode } from 'react';
import { expect, step, userEvent } from 'storybook/test';
import type { StoryContext } from '../types';

let mounts = 0;
const hookTrace: string[] = [];

declare global {
  interface Window {
    __scHookTrace?: string[];
  }
}

function pushHook(name: string): void {
  hookTrace.push(name);
  window.__scHookTrace = [...hookTrace];
}

interface ProbeProps {
  label: string;
}

function Probe({ label }: ProbeProps): ReactNode {
  return (
    <div style={{ display: 'grid', gap: 8, padding: 16, font: '13px/1.4 system-ui, sans-serif' }}>
      <span data-testid="probe-label">{label}</span>
      <span data-testid="loader-greeting" data-loaded="">
        waiting
      </span>
      <span data-testid="loader-mount" data-mount="">
        0
      </span>
      <input data-testid="play-input" defaultValue="" aria-label="play input" />
      <span data-testid="play-result">idle</span>
    </div>
  );
}

const meta = {
  title: 'Demo/Interactions',
  component: Probe,
  tags: ['interactions-demo'],
  parameters: {
    storycanvas: { height: 200, widths: [375], themes: ['light'], locales: ['ja'] },
  },
  args: { label: 'probe' },
};

export default meta;

export const Loaded = {
  args: { label: 'loader + play' },
  loaders: [
    async () => {
      mounts += 1;
      return { greeting: 'loader-value', mount: mounts };
    },
  ],
  render: (args: ProbeProps, context: StoryContext) => {
    const loaded = (context.loaded ?? {}) as { greeting?: string; mount?: number };
    return (
      <div style={{ display: 'grid', gap: 8, padding: 16, font: '13px/1.4 system-ui, sans-serif' }}>
        <span data-testid="probe-label">{args.label}</span>
        <span data-testid="loader-greeting">{loaded.greeting ?? 'missing'}</span>
        <span data-testid="loader-mount">{String(loaded.mount ?? 0)}</span>
        <input data-testid="play-input" defaultValue="" aria-label="play input" />
        <span data-testid="play-result">idle</span>
      </div>
    );
  },
  play: async ({ canvasElement }: StoryContext) => {
    const root = canvasElement as HTMLElement;
    const input = root.querySelector<HTMLInputElement>('[data-testid="play-input"]');
    if (!input) throw new Error('play input not found');
    await step('type-name', async () => {
      await userEvent.type(input, 'hello');
      await expect(input.value).toBe('hello');
    });
    await step('write-result', async () => {
      const output = root.querySelector('[data-testid="play-result"]');
      if (!output) throw new Error('play result not found');
      output.textContent = 'played';
      expect(output.textContent).toBe('played');
    });
  },
};

export const PlayFailure = {
  args: { label: 'play failure' },
  play: async () => {
    await step('first-step', async () => {
      expect(true).toBe(true);
    });
    await step('explode', async () => {
      throw new Error('play exploded');
    });
  },
};

export const Hooks = {
  args: { label: 'hooks' },
  beforeEach: [
    () => {
      pushHook('before');
    },
  ],
  afterEach: [
    () => {
      pushHook('after');
    },
  ],
  play: async () => {
    pushHook('play');
  },
};
