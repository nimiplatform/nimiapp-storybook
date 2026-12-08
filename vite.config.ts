import { defineConfig, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { nimiAppVitePlugin } from '@nimiplatform/app-tools/vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const appReact = fileURLToPath(new URL('./node_modules/react/index.js', import.meta.url));
const appReactDom = fileURLToPath(new URL('./node_modules/react-dom/index.js', import.meta.url));
const appReactJsxRuntime = fileURLToPath(new URL('./node_modules/react/jsx-runtime.js', import.meta.url));

function normalizeId(id: string): string {
  return id.split(path.sep).join('/');
}

function isNimiSdkModule(normalizedId: string): boolean {
  return (
    normalizedId.includes('/node_modules/@nimiplatform/sdk/')
    || normalizedId.includes('/node_modules/.pnpm/@nimiplatform+sdk@')
  );
}

function isNimiKitModule(normalizedId: string): boolean {
  return (
    normalizedId.includes('/node_modules/@nimiplatform/kit/')
    || normalizedId.includes('/node_modules/.pnpm/@nimiplatform+kit@')
  );
}

function chunkForModule(id: string): string | undefined {
  if (id.includes('/node_modules/react-dom/') || id.includes('/node_modules/react/')) {
    return 'vendor-react';
  }
  if (id.includes('/node_modules/i18next/') || id.includes('/node_modules/react-i18next/')) {
    return 'nimi-kit';
  }
  const normalized = normalizeId(id);
  if (isNimiSdkModule(normalized) && normalized.includes('/core-generated/')) {
    return 'nimi-sdk-generated';
  }
  if (isNimiSdkModule(normalized)) {
    return 'nimi-sdk';
  }
  if (isNimiKitModule(normalized)) {
    return 'nimi-kit';
  }
  return undefined;
}

export const storybookSharedConfig: UserConfig = {
  base: './',
  server: {
    watch: {
      // Local verification and Electron packaging must not reload an active AI conversation.
      ignored: ['**/.nimi/**', '**/.playwright-cli/**', '**/dist-electron/**', '**/dist-electron-package/**', '**/dist-web/**'],
    },
  },
  resolve: {
    alias: [
      { find: /^react$/, replacement: appReact },
      { find: /^react-dom$/, replacement: appReactDom },
      { find: /^react\/jsx-runtime$/, replacement: appReactJsxRuntime },
    ],
    dedupe: ['react', 'react-dom', 'react/jsx-runtime'],
  },
  optimizeDeps: {
    entries: ['index.html'],
    exclude: [
      '@nimiplatform/app-shell',
      '@nimiplatform/kit',
      '@nimiplatform/kit/ui',
      '@nimiplatform/kit/core/app-asset-media',
      '@nimiplatform/sdk',
      '@nimiplatform/sdk/ai',
      '@nimiplatform/sdk/app',
      '@nimiplatform/sdk/types',
    ],
  },
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: chunkForModule,
      },
    },
  },
};

export default defineConfig({
  ...storybookSharedConfig,
  plugins: [nimiAppVitePlugin(), react(), tailwindcss()],
});
