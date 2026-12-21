import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { build } from 'vite';
import { parse } from 'yaml';

const root = fileURLToPath(new URL('../', import.meta.url));
const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const manifestSource = parse(readFileSync(path.join(root, 'nimi.app.yaml'), 'utf8'));

const storefrontLocales = manifestSource.metadata.storefront.locales;

const EXPECTED_WEB_BUNDLE_MANIFEST = {
  format: 'nimi.web-bundle/v1',
  app_id: 'nimi.storybook',
  slug: 'storybook',
  version,
  client_id: 'nimi.storybook.web',
  origin: 'https://storybook.nimi.xyz',
  redirect_uri: 'https://storybook.nimi.xyz/',
  official_web_url: 'https://nimi.ai',
  realm_environment_id: 'production',
  entry: 'index.html',
  carriers: ['managed-web', 'web'],
  surface_tone: 'light',
  access_mode: 'guest-preview',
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
  safety_profile: manifestSource.safety_profile,
  capability_contract_refs: ['text.generate'],
  shell_bootstrap: {
    appId: 'nimi.storybook',
    slug: 'storybook',
    description: manifestSource.locales.en.summary,
    tagline: storefrontLocales.en.tagline,
    highlights: storefrontLocales.en.highlights.map(({ title, description }) => ({ title, description })),
    locales: {
      zh: {
        displayName: manifestSource.locales.zh.display_name,
        description: manifestSource.locales.zh.summary,
        tagline: storefrontLocales.zh.tagline,
        highlights: storefrontLocales.zh.highlights.map(({ title, description }) => ({ title, description })),
      },
    },
    iconUrl: `/_releases/${version}/app-icon.png`,
    introductionUrl: `https://nimi.ai/apps/${manifestSource.public_slug}`,
    displayName: 'Storybook',
    clientId: 'nimi.storybook.web',
    officialWebBaseUrl: 'https://nimi.ai',
    realmEnvironmentId: 'production',
    accessMode: 'guest-preview',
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
  const result = await withEnv(
    { NIMI_DEV_REALM: undefined, NIMI_WEB_VERSION: version, NIMI_WEB_ARCHIVE: undefined },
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
    output.some(item => item.fileName.startsWith(`_releases/${version}/assets/`) && item.fileName.endsWith('.js')),
    `versioned JS asset missing under _releases/${version}/assets/`,
  );
});
