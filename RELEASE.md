# Release Process

Storybook uses Nimi’s shared desktop carrier. The `managed-web` declaration in `nimi.app.yaml` produces one `desktop-universal` package for Windows x64 and macOS arm64. The hosted Web workflow builds a separate static archive.

## Triggers

1. Tag push: push an annotated tag matching `vX.Y.Z` or `vX.Y.Z-rc.N` to
   `main`.
2. Manual dispatch: run the workflow on the selected ref with no inputs. It
   builds a development candidate from that ref's `package.json` version and
   uploads the candidate artifacts; it does not publish a GitHub Release.

Only tag pushes enter the production release job. The tag must exactly match
`v` plus the package version, be annotated, and point to a commit on the
repository's canonical default branch. Production preflight and platform
admission remain separate requirements.

## Versioning

Semantic Versioning ([semver.org](https://semver.org/)).

- MAJOR: incompatible persisted project schema or removal of an admitted
  `SBK-*` contract.
- MINOR: new product surface, new admitted `SBK-*` rule family, or new canonical
  Storybook record.
- PATCH: bug fix, dependency bump, or refactor with no contract change.

The version string lives in `package.json`:

| File | Field |
| --- | --- |
| `package.json` | `"version"` |

## Pre-flight Checklist

```bash
pnpm install --frozen-lockfile
pnpm exec nimi-app sync
pnpm exec nimicoding sync --check
pnpm nimicoding:doctor
pnpm run spec:authority:check
pnpm run spec:authority:compile
pnpm run lint
pnpm run local-audit
pnpm exec nimi-app check --production
pnpm exec nimi-app test
pnpm exec nimi-app build --target desktop-universal --production
pnpm exec nimi-app pack --target desktop-universal --production
pnpm exec nimi-app pack --aggregate
```

## Publication prerequisites

Protect `v*` and `web-v*` against tag updates and deletion. Enable immutable releases and configure the repository secret `NIMI_REPOSITORY_ADMIN_TOKEN` with read-only Administration access for the settings check.

After release approval, use the protected default branch commit. The desktop workflow takes an annotated `v<version>` matching `package.json`. The hosted Web workflow takes `web-vX.Y.Z` and runs `pnpm run build:web:release` with the version and archive path from the workflow. Verify each release before submitting it to the Registry.

## Governance Projection Sync

If `@nimiplatform/nimi-coding` ships a new minor/major version, bump it in
`package.json` and rerun:

```bash
pnpm install
pnpm exec nimicoding sync --apply
pnpm nimicoding:doctor
```
