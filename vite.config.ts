import { defineConfig } from 'vite';
import { createStorycanvasConfig } from './vite/config.ts';

export default defineConfig(({ command }) => createStorycanvasConfig({ command }));
