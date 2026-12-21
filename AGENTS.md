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

- For Nimi feasibility, integration, upgrades, Home introductions, verification or release, use the [App lifecycle guide](.agents/skills/nimi-app-lifecycle/SKILL.md) and the relevant scenario. Follow this App's own guides for business tasks.
- Keep the user's scope and decisions. Audits and plans deliver evidence and recommendations. Implement only when authorized. Recheck earlier assumptions if inputs change.
- `nimi.app.yaml` v2 declares intent. `package.json` supplies the version. Preserve the App's Host, product logic, accounts, registry ranges and licenses. Use the public SDK and App Shell for Nimi access.
- **Keep integration non-intrusive and ownership clear**: Nimi Center (`<nimi-shell>`) owns sign-in, PC connection status, transient reconnect notices and model selection. Mount `<nimi-shell>` as an empty sibling (never wrap the App root) and gate Nimi actions on demand with `requireNimiRuntime()`. Do not add persistent Nimi status bars, connection badges or optional-slot nags to App headers, sidebars or onboarding. Unauthenticated usage, draft lifecycle and local/managed storage strategy belong strictly to the App, not Nimi.
- Keep the English Home introduction in `NIMI_APP.md` and translations in `NIMI_APP.<lang>.md` for other languages. Keep App-specific instructions outside this managed block and the lifecycle skill directory.
- Verify the actual user outcome. Report command checks separately and mark relevant unrun paths `NOT-VERIFIED` with their impact.
<!-- nimi-app:managed:end -->
