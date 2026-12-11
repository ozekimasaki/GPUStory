import { defineConfig, type UserConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { storycanvasPlugin } from './vite';
import { normalizeMainConfig } from './src/storybook/config.ts';
import mainConfigInput from './.storybook/main.ts';

// `.storybook/main.ts` を開発・ビルド両方の唯一の設定源にする。
const root = fileURLToPath(new URL('.', import.meta.url));
const mainConfig = normalizeMainConfig(mainConfigInput, {
  configDir: fileURLToPath(new URL('./.storybook', import.meta.url)),
  root,
});

export default defineConfig(async ({ command }) => {
  const base: UserConfig = {
    root,
    base: mainConfig.base,
    plugins: [react(), tailwindcss(), ...storycanvasPlugin({ mainConfig })],
    resolve: {
      alias: {
        'storybook/preview-api': fileURLToPath(new URL('./src/stories/previewApi.ts', import.meta.url)),
        'storybook/test': fileURLToPath(new URL('./src/stories/testApi.ts', import.meta.url)),
      },
    },
    server: { port: 5174, strictPort: true },
  };
  if (!mainConfigInput.viteFinal) return base;
  return (await mainConfigInput.viteFinal(base, {
    configType: command === 'build' ? 'PRODUCTION' : 'DEVELOPMENT',
  })) as UserConfig;
});