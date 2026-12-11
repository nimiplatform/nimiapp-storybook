import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(import.meta.dirname, '..');

function read(relPath) {
  return readFileSync(path.join(root, relPath), 'utf8');
}

test('storybook repository exposes nimicoding governance, v2 manifest, and product authority', () => {
  assert.match(read('.nimi/methodology/authority-authoring.yaml'), /nimicoding\.authority\/v2/);
  const manifest = read('nimi.app.yaml');
  assert.match(manifest, /^schema_version: 2$/m);
  assert.match(manifest, /^app_id: nimi\.storybook$/m);
  assert.match(manifest, /^carriers:/m);
  assert.equal(existsSync(path.join(root, 'NIMI_APP.md')), true);
  assert.equal(existsSync(path.join(root, 'NIMI_APP.zh-CN.md')), true);
  assert.equal(existsSync(path.join(root, 'NIMI_APP.en.md')), false);
  assert.equal(existsSync(path.join(root, '.nimi/config/app-identity.yaml')), false);
  assert.equal(existsSync(path.join(root, '.nimi/config/build-profile.yaml')), false);
  assert.match(
    read('.nimi/spec/storybook/canonical/product.authority.yaml'),
    /rule\.storybook\.product\.r001/,
  );
  assert.match(
    read('.nimi/spec/storybook/canonical/runtime-ai.authority.yaml'),
    /rule\.storybook\.runtime-ai\.r001/,
  );
});

test('storybook authority is a closed v2 corpus without the legacy project placeholder', () => {
  const product = read('.nimi/spec/storybook/canonical/product.authority.yaml');
  assert.match(product, /format: nimicoding\.authority\/v2/);
  assert.doesNotMatch(product, /\.nimi\/spec\/project/);
});

test('gitflow and local state boundaries match standalone app expectations', () => {
  const gitignore = read('.gitignore');
  assert.match(gitignore, /\.nimi\/local\//);
  assert.match(gitignore, /\.nimi\/cache\//);
  assert.match(gitignore, /\.nimi\/topics\//);
  assert.match(read('CHANGELOG.md'), /Keep a Changelog/);
  assert.match(read('RELEASE.md'), /pnpm nimicoding:doctor/);
  assert.doesNotMatch(read('ADMISSION.md'), /pnpm run init/);
});
