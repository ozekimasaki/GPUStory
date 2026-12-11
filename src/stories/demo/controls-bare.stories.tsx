function Bare() {
  return <div style={{ padding: 16, font: '13px/1.4 system-ui, sans-serif' }}>Controls の無い story</div>;
}

const meta = {
  title: 'Demo/Controls Bare',
  component: Bare,
  tags: ['controls-demo'],
  parameters: {
    storycanvas: { height: 64, widths: [375], themes: ['light'], locales: ['ja'] },
  },
};

export default meta;

export const Empty = {};
