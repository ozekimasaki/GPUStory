import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { storycanvasPlugin } from './vite';

export default defineConfig({
  plugins: [react(), tailwindcss(), ...storycanvasPlugin()],
  resolve: {
    alias: {
      'storybook/preview-api': fileURLToPath(new URL('./src/stories/previewApi.ts', import.meta.url)),
      'storybook/test': fileURLToPath(new URL('./src/stories/testApi.ts', import.meta.url)),
    },
  },
  server: { port: 5174, strictPort: true },
});
