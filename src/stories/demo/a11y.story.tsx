import { defineStory } from '../defineStory';

function Violations() {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 8 }}>
      <img src={`${import.meta.env.BASE_URL}backdrops/dawn.svg`} width={80} height={48} />
      <button type="button" data-testid="a11y-empty-button" />
      <input data-testid="a11y-unlabeled-input" />
      <span style={{ color: '#d0d0d0' }}>Low contrast text</span>
    </div>
  );
}

function Clean() {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 8 }}>
      <button type="button" aria-label="Action">
        Action
      </button>
      <img src={`${import.meta.env.BASE_URL}backdrops/aurora.svg`} width={80} height={48} alt="Aurora backdrop" />
      <label>
        Name
        <input data-testid="a11y-labelled-input" />
      </label>
    </div>
  );
}

// axe-core をブラウザで実行する検証用。csf tag は付けず、CSF 行列の期待値に影響させない。
export const meta = defineStory<Record<string, never>>({
  id: 'demo/a11y',
  title: 'A11y Demo',
  component: Violations,
  tags: ['a11y-demo'],
  height: 140,
  widths: [375],
  themes: ['light'],
  locales: ['ja'],
  variants: [
    {
      id: 'violations',
      label: 'Violations',
      props: {},
      render: () => <Violations />,
    },
    {
      id: 'clean',
      label: 'Clean',
      props: {},
      render: () => <Clean />,
    },
    {
      id: 'disabled',
      label: 'Disabled',
      props: {},
      render: () => <Clean />,
      parameters: { a11y: { disable: true } },
    },
    {
      id: 'manual',
      label: 'Manual',
      props: {},
      render: () => <Clean />,
      parameters: { a11y: { manual: true } },
    },
  ],
});