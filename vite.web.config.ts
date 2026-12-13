import { defineConfig, loadEnv, mergeConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { nimiAppVitePlugin } from '@nimiplatform/app-tools/vite';
import { storybookSharedConfig } from './vite.config.js';

export default defineConfig(({ mode }) => {
  const localWeb = process.env.NIMI_WEB_LOCAL_DEV === '1';
  return mergeConfig(storybookSharedConfig, {
    envDir: localWeb ? false : undefined,
    plugins: [
      nimiAppVitePlugin({
        root: import.meta.dirname,
        env: localWeb ? process.env : { ...loadEnv(mode, import.meta.dirname, ''), ...process.env },
        release: mode === 'web-release',
      }),
      {
        name: 'storybook-web-entry',
        transformIndexHtml: {
          order: 'pre',
          handler: (html: string) => html.replace('/src/main.tsx', '/src/main.web.tsx'),
        },
      },
      react(),
      tailwindcss(),
    ],
    build: { outDir: 'dist-web', emptyOutDir: true },
  });
});
