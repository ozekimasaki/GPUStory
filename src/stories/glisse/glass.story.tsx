import { Glass } from 'glisse';
import { defineStory } from '../defineStory';

const panel = (title: string, body: string) => (
  <>
    <div style={{ fontSize: 15, fontWeight: 600 }}>{title}</div>
    <div style={{ fontSize: 13, opacity: 0.85, marginTop: 4 }}>{body}</div>
  </>
);

const baseStyle = { borderRadius: 24, padding: 16, width: '100%', boxSizing: 'border-box', color: '#fff' } as const;

export const meta = defineStory({
  id: 'glisse/glass',
  title: 'Glass',
  component: Glass,
  tags: ['glisse', 'surface'],
  height: 200,
  backdrop: 'image',
  variants: [
    { id: 'regular', label: 'Regular', props: { style: baseStyle, children: panel('Regular', 'Frosts what is behind it.') } },
    { id: 'clear', label: 'Clear', props: { variant: 'clear', style: baseStyle, children: panel('Clear', 'Lets the picture through, bent at the rim.') } },
    { id: 'interactive', label: 'Interactive', props: { interactive: true, style: baseStyle, children: panel('Interactive', 'Lights up under the pointer.') } },
    { id: 'tint', label: 'Tint', props: { tint: '#34d399', style: baseStyle, children: panel('Tinted', 'A colour tints the glass.') } },
  ],
});