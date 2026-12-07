import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { storycanvasPlugin } from './vite';

export default defineConfig({
  plugins: [react(), tailwindcss(), ...storycanvasPlugin()],
  server: { port: 5174, strictPort: true },
});
