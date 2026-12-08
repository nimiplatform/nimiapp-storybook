import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { build } from 'vite';
import { hostedWebViteConfig } from '@nimiplatform/app-tools/web/release';

const root = fileURLToPath(new URL('../', import.meta.url));
const workspaceYamlPath = path.join(root, 'pnpm-workspace.yaml');
const hasLocalNimiOverrides = existsSync(workspaceYamlPath)
  && /@nimiplatform\/[^\n]*file:/u.test(readFileSync(workspaceYamlPath, 'utf8'));

const EXPECTED_WEB_BUNDLE_MANIFEST = {
  format: 'nimi.web-bundle/v1',
  app_id: 'nimi.storybook',
  slug: 'storybook',
  version: '0.1.11',
  client_id: 'nimi.storybook.web',
  origin: 'https://storybook.nimi.xyz',
  redirect_uri: 'https://storybook.nimi.xyz/',
  official_web_url: 'https://nimi.ai',
  realm_environment_id: 'production',
  entry: 'index.html',
  carriers: ['managed-web', 'web'],
  surface_tone: 'light',
  access_mode: 'auth-required',
  app_access: ['runtime.consume'],
  ai_slots: [
    {
      slot_id: 'main',
      capability_contract: 'text.generate',
      label: 'Narrative Text',
      description: 'Used for story adaptation, branching chapters, and in-scene character dialogue.',
      required: false,
    },
  ],
  capability_contract_refs: ['text.generate'],
  shell_bootstrap: {
    appId: 'nimi.storybook',
    slug: 'storybook',
    displayName: 'Storybook',
    clientId: 'nimi.storybook.web',
    officialWebBaseUrl: 'https://nimi.ai',
    realmEnvironmentId: 'production',
    accessMode: 'auth-required',
    surfaceTone: 'light',
    aiSlots: [
      {
        slotId: 'main',
        capabilityContract: 'text.generate',
        label: 'Narrative Text',
        description: 'Used for story adaptation, branching chapters, and in-scene character dialogue.',
        required: false,
      },
    ],
    remoteAccess: { mode: 'direct' },
  },
};

async function withEnv(overrides, fn) {
  const previous = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    previous.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of previous.entries()) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('web local-dev build starts from its web entry', async () => {
  const result = await withEnv({ NIMI_DEV_REALM: 'local' }, () =>
    build({
      root,
      configFile: path.join(root, 'vite.web.config.ts'),
      mode: 'web',
      logLevel: 'silent',
      build: { write: false, minify: false },
    }),
  );
  const bundles = Array.isArray(result) ? result : [result];
  const modules = bundles.flatMap(bundle => bundle.output)
    .filter(item => item.type === 'chunk')
    .flatMap(chunk => Object.keys(chunk.modules))
    .map(id => id.replaceAll('\\', '/'));
  assert.ok(modules.some(id => id.endsWith('/src/main.web.tsx')), 'web entry was not bundled');
  assert.ok(!modules.some(id => id.endsWith('/src/main.tsx')), 'Desktop entry leaked into the web bundle');
});

test('web hosted release build enforces published dependencies and projects storybook v2 bundle identity', async () => {
  if (hasLocalNimiOverrides) {
    await assert.rejects(
      withEnv(
        { NIMI_DEV_REALM: undefined, NIMI_WEB_VERSION: '0.1.11', NIMI_WEB_ARCHIVE: undefined },
        () =>
          build({
            root,
            configFile: path.join(root, 'vite.web.config.ts'),
            mode: 'web-release',
            logLevel: 'silent',
            build: { write: false, minify: false },
          }),
      ),
      /Production release preflight requires published Nimi dependencies/,
    );
    const manifestYaml = readFileSync(path.join(root, 'nimi.app.yaml'), 'utf8');
    const releaseConfig = hostedWebViteConfig(manifestYaml, { NIMI_WEB_VERSION: '0.1.11' }, undefined, { production: false });
    assert.equal(releaseConfig.build.assetsDir, '_releases/0.1.11/assets');
    let emitted = null;
    releaseConfig.plugins[0].generateBundle.call({
      emitFile(file) { emitted = file; },
    });
    assert.equal(emitted?.fileName, 'nimi-web-bundle.json');
    assert.deepEqual(JSON.parse(emitted.source), EXPECTED_WEB_BUNDLE_MANIFEST);
    return;
  }

  const result = await withEnv(
    { NIMI_DEV_REALM: undefined, NIMI_WEB_VERSION: '0.1.11', NIMI_WEB_ARCHIVE: undefined },
    () =>
      build({
        root,
        configFile: path.join(root, 'vite.web.config.ts'),
        mode: 'web-release',
        logLevel: 'silent',
        build: { write: false, minify: false },
      }),
  );
  const bundles = Array.isArray(result) ? result : [result];
  const output = bundles.flatMap(bundle => bundle.output);
  const modules = output
    .filter(item => item.type === 'chunk')
    .flatMap(chunk => Object.keys(chunk.modules))
    .map(id => id.replaceAll('\\', '/'));
  assert.ok(modules.some(id => id.endsWith('/src/main.web.tsx')), 'web-release entry was not bundled');
  assert.ok(!modules.some(id => id.endsWith('/src/main.tsx')), 'Desktop entry leaked into the hosted Web bundle');

  const manifestAsset = output.find(item => item.type === 'asset' && item.fileName === 'nimi-web-bundle.json');
  assert.ok(manifestAsset && typeof manifestAsset.source === 'string', 'nimi-web-bundle.json missing');
  const manifest = JSON.parse(manifestAsset.source);
  assert.deepEqual(manifest, EXPECTED_WEB_BUNDLE_MANIFEST);
  assert.ok(
    output.some(item => item.fileName.startsWith('_releases/0.1.11/assets/') && item.fileName.endsWith('.js')),
    'versioned JS asset missing under _releases/0.1.11/assets/',
  );
});
