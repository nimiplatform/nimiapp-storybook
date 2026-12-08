import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const manifest = readFileSync(path.join(root, 'nimi.app.yaml'), 'utf8');
const gitignore = readFileSync(path.join(root, '.gitignore'), 'utf8');
const release = readFileSync(path.join(root, 'RELEASE.md'), 'utf8');

for (const pattern of [
  /^schema_version:\s*2$/m,
  /^app_id:\s*nimi\.storybook$/m,
  /^carriers:/m,
  /^ai_slots:/m,
  /^storage_policy:/m,
]) {
  if (!pattern.test(manifest)) {
    throw new Error(`nimi.app.yaml missing v2 manifest marker: ${pattern}`);
  }
}

for (const retired of [
  '.nimi/scaffold.lock.json',
  '.nimi/app-scaffold/intent.json',
  '.nimi/config/app-identity.yaml',
  '.nimi/config/build-profile.yaml',
  '.nimi/admission/submission.yaml',
  '.nimi/contracts/scaffold-boundary.yaml',
  'NIMI_APP.en.md',
]) {
  if (existsSync(path.join(root, retired))) {
    throw new Error(`Retired Wave-0 artifact still present: ${retired}`);
  }
}

if (!existsSync(path.join(root, 'NIMI_APP.md'))) {
  throw new Error('Root English introduction NIMI_APP.md is missing');
}

for (const marker of ['.nimi/local/', '.nimi/cache/', '.nimi/topics/']) {
  if (!gitignore.includes(marker)) {
    throw new Error(`gitignore missing nimicoding local-state marker: ${marker}`);
  }
}

if (
  !release.includes('pnpm exec nimicoding sync --check')
  || !release.includes('pnpm run spec:authority:check')
) {
  throw new Error('release governance markers missing');
}

console.log('[nimi-app] local-audit pre-submission self-check passed');
