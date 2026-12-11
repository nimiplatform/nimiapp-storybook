# Storybook AGENTS.md

> Authoritative module-level instructions for AI agents working on Storybook.

## Identity

- Canonical Nimi app_id: `nimi.storybook`
- Product slug: `storybook`
- Electron host app_id: `nimi.storybook`
- One-line: A genre-neutral interactive narrative app with Studio, Play, and
  an app-owned truth-package Engine.
- Status: Pre-Alpha, not launched.

## Architecture

| Layer | Technology | Location |
|-------|------------|----------|
| Desktop shell | Electron, Desktop-supervised | `src-electron/` |
| Frontend | React 19 + Vite 7 | `src/` |
| Product authority | v2 canonical authority + app-local Storybook Engine | `.nimi/spec/storybook/canonical/**`, `src/storybook/engine/**` |
| Runtime / auth | Nimi SDK + Kit auth broker | `src/shell/infra/**`, `src/shell/auth/**`, `src/shell/app-shell/**` |
| AI config | Runtime-owned App AIConfig + Kit ModelConfig | `src/storybook/ai/storybook-ai-config-store.ts`, `src/shell/ai/**` |
| UI components | `@nimiplatform/kit` | Public npm dependency selected by app-tools sync |
| Dev port | 1473 | `package.json`, `nimi.app.yaml` |

## Spec Authority & Sync

`.nimi/spec/storybook/**` is Storybook's project-local product authority.
Normative product authority belongs only in closed v2 containers under
`.nimi/spec/storybook/canonical/*.authority.yaml`.

Refresh the package-managed authoring guide with:

```bash
pnpm exec nimicoding sync --apply
```

When spec and code conflict, classify implementation behavior against the
kernel authority first. Retained behavior may update spec only through an
explicit redesign/admission decision; otherwise align implementation or track
the mismatch as a defect. Do not promote bugs, fail-open behavior, placeholder
data writes, orphan surfaces, or implementation-only behavior into authority.

Before making product changes:

1. Read `.nimi/methodology/authority-authoring.yaml`.
2. Read the affected canonical container or bounded authority context.
3. Read the affected source under `src/storybook/**`, `src/shell/**`, and
   tests under `test/**`.

### Key Contracts

| Contract | Rule Family | Governs |
|----------|-------------|---------|
| `.nimi/spec/storybook/canonical/product.authority.yaml` | Product boundaries, truth ownership, lifecycle |
| `.nimi/spec/storybook/canonical/data-model.authority.yaml` | Truth package, refs, evidence, projection, run provenance |
| `.nimi/spec/storybook/canonical/runtime-ai.authority.yaml` | Runtime auth, SDK/Kit AI Config, dispatch boundaries |
| `.nimi/spec/storybook/canonical/ia.authority.yaml` | Studio, Play, settings separation |
| `.nimi/spec/storybook/canonical/removed-surfaces.authority.yaml` | Hard removals |

## Boundaries

- Storybook Engine (`src/storybook/engine/**`) implements the app-owned
  rule-of-truth authority defined by `.nimi/spec/storybook/canonical/**`. The
  `storybook-truth-package` is canonical; Studio, Play, render, and runtime
  generation surfaces are projections with governing truth refs.
- Runtime account auth uses the shared Kit Desktop or Web factory. Desktop remains
  Home-managed; Web uses its own admitted source and official scoped Nimi login.
  Nimi owns admission, authorization and credentials; Storybook observes public
  session posture and captured consumption scopes only.
- AI execution flows only through protected App Access SDK surfaces and a
  Runtime-owned App AIConfig. No provider/model hardcoding, no app-local provider
  routing, no fabricated output. Missing binding/runtime fails closed to typed
  unavailable.
- Storybook memory/run/transcript/feedback data is app-internal and
  project-scoped only. Realm is structural reference only; Forge and external
  narrative engines are design references, not imports.
- `.nimi/admission/**` is a developer-submitted input. Platform admission,
  release descriptors, ordinary-user visibility, and permission grants are
  platform-owned after review.

## Forbidden Shortcuts

- No app-level REST bypass around SDK.
- No local-first-party auth shim.
- No duplicate auth/session/permission/admission truth.
- No local canonical mirror of Runtime/Realm data.
- No provider/model constants as product truth.
- No compatibility dual-write or pseudo-success state.
- No importing Runtime internals or Desktop product source.

## Verification

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm run build
pnpm run validate
pnpm run local-audit
pnpm nimicoding:doctor
pnpm run spec:authority:check
pnpm run spec:authority:compile
```

## Retrieval Defaults

Start with: `.nimi/spec/storybook/canonical/`, `src/storybook/engine/`,
`src/storybook/ai/`, `src/storybook/store/`, `src/storybook/ui/`,
`src/shell/infra/`, `src/shell/ai/`, `src/shell/app-shell/`, `test/`.

Skip: `node_modules/`, `dist/`, `dist-electron/`,
lockfiles, `.nimi/cache/`, `.nimi/local/`, `.nimi/topics/`.

<!-- nimicoding:managed:agents:start -->
# Nimi Coding Managed Block

- Canonical product authority lives under `.nimi/spec/**` (`*.authority.yaml` or `*.authority.md` only). Keep derived and local verification output under `.nimi/local/**`; it is never product authority.
- Invoke the pinned project-local CLI as `pnpm exec nimicoding` from the repository root (never a global `nimicoding` binary in `PATH`). Routine implementation against settled contracts needs no authority call; query on demand when editing `.nimi/spec/**` or resolving an authority, ownership, static-dependency, or explicit-link question.
- Before editing authority, running authority or code queries, or adding `@nimi-authority` markers, read `.nimi/methodology/authority-authoring.yaml` on demand for full commands, budgets, boundaries, and examples.
- After editing `.nimi/spec/**`, run `pnpm exec nimicoding authority fmt` on each changed file, then `pnpm exec nimicoding authority check .nimi/spec` on the complete canonical root. Refused, missing, or incomplete results supply no usable context; pause only decisions that depend on them.
<!-- nimicoding:managed:agents:end -->

<!-- nimi-app:managed:start -->
## Nimi App development

- For auditing adaptation feasibility or cost, creating, adapting, upgrading or releasing this App, read [the lifecycle skill](.agents/skills/nimi-app-lifecycle/SKILL.md) and only the relevant scenario. Audit-only requests do not begin implementation; prior reports remain evidence-dependent.
- `nimi.app.yaml` (`schema_version: 2`) is the sole declarative intent file (`carriers`, `locales.en`, `ai_slots`, `remote_access`, `surface_tone`, `storage_policy`, `build`), and `package.json` is the sole version source. Use `@nimiplatform/app-shell` (`<nimi-shell>`, `<nimi-status-pill>`, `<nimi-model-pill slot-id="...">`, `waitForNimiShell()`) and `nimiAppVitePlugin()` from `@nimiplatform/app-tools/vite`. Never import `@nimiplatform/app-shell/runtime` in `web`/`managed-web` carriers or use `<nimi-model-pill slot=...>`.
- Keep App-owned product behavior, Host code, business accounts and non-AI services with this repository. Declare registry versions for `@nimiplatform/sdk` and `@nimiplatform/app-shell`, plus `@nimiplatform/kit` for `native` Electron hosts or optional Kit UI and loopback OpenAI support. Keep the App's ranges when updating App Tools.
- Development and local `pack --target <t> --production` may consume complete local `.tgz` overrides; public `check --production`, `build --production`, `check/pack --storefront --production`, and `web-release` require published registry resolutions. `check` unconditionally verifies installed `node_modules` freshness for all `@nimiplatform/*` dependencies.
- App Tools owns its lifecycle skill, this block, managed release workflows and scaffold lock (for fresh scaffolds); preserve other instructions, product source and licenses. Existing adoption does not create a scaffold lock or redundant `.nimi/*.yaml` files.
- Maintain root `NIMI_APP.md` as the canonical English (`en`) user introduction (purpose, first steps, configuration, data handling, limitations and help) and `NIMI_APP.<lang>.md` for non-`en` locales; `NIMI_APP.en.md`, `metadata.readme` and README fallback are strictly forbidden. Sync never overwrites or recreates user introductions.
- Product-operation guides apply to their specific business tasks; they do not replace the Nimi development boundary.
- Reuse the user's confirmed scope and authorization. Report command checks separately from actual App journeys; unrun relevant paths remain NOT-VERIFIED.
<!-- nimi-app:managed:end -->
