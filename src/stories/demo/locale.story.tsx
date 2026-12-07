import { Button } from 'glisse';
import { defineStory } from '../defineStory';

const COPY: Record<string, { save: string; cancel: string; hint: string }> = {
  ja: { save: '保存', cancel: 'キャンセル', hint: 'ロケール軸: context.locale で切替' },
  en: { save: 'Save', cancel: 'Cancel', hint: 'Locale axis: switched via context.locale' },
};

export const meta = defineStory({
  id: 'demo/locale',
  title: 'Locale Axis',
  component: Button,
  tags: ['demo', 'locale'],
  height: 96,
  locales: ['ja', 'en'],
  variants: [
    {
      id: 'actions',
      label: 'Actions',
      props: {},
      render: (_props, ctx) => {
        const copy = COPY[ctx.locale] ?? COPY.ja;
        return (
          <div style={{ display: 'grid', gap: 8, justifyItems: 'center' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="filled">{copy.save}</Button>
              <Button>{copy.cancel}</Button>
            </div>
            <span style={{ fontSize: 11, opacity: 0.65 }}>{copy.hint}</span>
          </div>
        );
      },
    },
  ],
});
