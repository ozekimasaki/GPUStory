// CSF 側から locale 軸を上書きするデモ: parameters.storycanvas.locales + context.globals.locale
const COPY: Record<string, string> = { ja: 'こんにちは', en: 'Hello' };

const meta = {
  title: 'CSF/Locale Banner',
  tags: ['csf-demo', 'locale'],
  parameters: { storycanvas: { height: 56, locales: ['ja', 'en'] } },
};

export default meta;

export const Greeting = {
  render: (_args: Record<string, unknown>, ctx: { globals: { locale?: string } }) => {
    const text = COPY[ctx.globals.locale ?? 'ja'] ?? COPY.ja;
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100%', fontSize: 18, fontWeight: 600 }}>{text}</div>
    );
  },
};
