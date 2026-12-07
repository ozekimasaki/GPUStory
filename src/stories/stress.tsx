import { defineStory } from './defineStory';
import type { StoryMeta } from './types';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = ['Aurora', 'Basalt', 'Cinder', 'Delta', 'Ember', 'Fjord', 'Glacier', 'Harbor', 'Ion', 'Juniper', 'Kelp', 'Lumen'];

const panelStyle = {
  width: '100%',
  borderRadius: 20,
  padding: 16,
  boxSizing: 'border-box',
  background: 'rgba(15, 23, 42, 0.55)',
  border: '1px solid rgba(255, 255, 255, 0.22)',
  color: '#fff',
} as const;

const buttonStyle = {
  height: 28,
  padding: '0 12px',
  borderRadius: 14,
  border: '1px solid rgba(255,255,255,0.35)',
  background: 'rgba(255,255,255,0.18)',
  color: '#fff',
  fontSize: 12,
} as const;

export function makeStressStory(instanceCount: number): StoryMeta {
  const variantCount = Math.max(1, Math.ceil(instanceCount / 4));
  const rand = mulberry32(1234);
  const variants = Array.from({ length: variantCount }, (_, i) => {
    const title = `${WORDS[Math.floor(rand() * WORDS.length)]} ${WORDS[Math.floor(rand() * WORDS.length)]}`;
    const filled = rand() > 0.5;
    const checked = rand() > 0.5;
    const slider = Math.floor(rand() * 100);
    return {
      id: `s${i}`,
      label: `Panel ${i}`,
      height: 180,
      props: {},
      render: () => (
        <div style={panelStyle}>
          <div style={{ fontSize: 14, fontWeight: 600 }}>{title}</div>
          <div style={{ fontSize: 12, opacity: 0.8, marginTop: 2 }}>Synthetic stress panel {i}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
            <button type="button" style={{ ...buttonStyle, ...(filled ? { background: '#38bdf8', borderColor: '#38bdf8', color: '#082f49' } : {}) }}>
              {filled ? 'Run' : 'Open'}
            </button>
            <input type="checkbox" aria-label={`toggle-${i}`} defaultChecked={checked} style={{ width: 16, height: 16 }} />
            <input type="range" aria-label={`level-${i}`} defaultValue={slider} style={{ flex: 1 }} />
          </div>
        </div>
      ),
    };
  });
  return defineStory({
    id: 'stress/panel',
    title: 'StressPanel',
    component: () => null,
    tags: ['stress'],
    height: 180,
    backdrop: 'image',
    variants,
  });
}