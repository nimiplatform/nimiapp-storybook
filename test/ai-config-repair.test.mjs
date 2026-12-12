import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import {
  loadStorybookAIConfig,
  versionStorybookAIConfig,
} from '../src/storybook/ai/storybook-ai-config-store.ts';

function appConfig(capabilities = []) {
  return {
    owner: { owner: { oneofKind: 'app', app: { appId: 'nimi.storybook' } } },
    capabilities,
  };
}

test('Storybook has no renderer-owned AIConfig persistence or automatic migration', () => {
  const source = readFileSync(new URL('../src/storybook/ai/storybook-ai-config-store.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /localStorage|indexedDB|quarantine|LegacyStorage/);
});

test('Storybook reads the main configuration and revision from the same Runtime snapshot', async () => {
  const config = appConfig();
  const loaded = await loadStorybookAIConfig({
    async get(query) {
      assert.deepEqual(query, { slotId: 'main' });
      return { config, revision: '23', effectiveSelections: [] };
    },
  });
  assert.deepEqual(loaded, { config, revision: '23' });
  assert.equal(versionStorybookAIConfig(loaded.config), versionStorybookAIConfig(config));
});

test('Storybook rejects a mismatched Runtime App AIConfig owner', async () => {
  const client = {
    async get() {
      return { config: { owner: { owner: { oneofKind: 'app', app: { appId: 'app.other' } } }, capabilities: [] }, revision: '1', effectiveSelections: [] };
    },
  };
  await assert.rejects(loadStorybookAIConfig(client), /exact nimi\.storybook App/);
});

test('Storybook keeps empty snapshots and missing configuration unavailable', async () => {
  assert.equal(await loadStorybookAIConfig({ async get() { return { config: null, revision: '1' }; } }), null);
  assert.equal(await loadStorybookAIConfig({
    async get() { throw Object.assign(new Error('missing'), { reasonCode: 'ai-config-not-found' }); },
  }), null);
});
