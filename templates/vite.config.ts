import { defineConfig } from 'vite';
import { createStorycanvasConfig } from '../vite/config.mjs';

export default defineConfig(({ command }) => createStorycanvasConfig({
  command,
  cwd: process.env.STORYCANVAS_PROJECT_DIR,
  configFile: process.env.STORYCANVAS_CONFIG_FILE,
}));
