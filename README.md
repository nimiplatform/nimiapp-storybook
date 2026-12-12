# Storybook

Choose a path through a story, save a checkpoint and try a different ending. Use [Play and Studio](NIMI_APP.md) or the [中文使用指南](NIMI_APP.zh-CN.md) to start reading or build your own story.

## Play

Open a story from the shelf, import a character card or load a lorebook. Existing choices follow the rules of the authored story. Each run keeps its own conversation and branch history. Reading and choosing an existing branch work without a model.

## Studio

Edit a scene, assign the cast and playtest the branches before exporting a story. For dialogue or a rewrite, choose a writing model with the Nimi button on the side. Inspect proposed edits and undo an accepted change if needed. A cloud writing model receives the context used by the selected operation.

## Development

Use the Node and pnpm versions in `package.json`. Run `pnpm install --frozen-lockfile` and open the supervised app with `pnpm dev` from a signed-in Nimi Home with Developer Mode enabled. Use `pnpm run dev:web` for the browser and the CLI's existing registration selector when returning to saved stories.

Run `pnpm run typecheck`, `pnpm test`, `pnpm run lint` and `pnpm exec nimi-app check --production`. Build with `pnpm run build` or `pnpm run build:web:release`. Test branch history and export with separate runs of the same story.

Earlier release links  [v0.1.9](https://github.com/nimiplatform/nimiapp-storybook/releases/tag/v0.1.9) · [#89](https://github.com/nimiplatform/nimi-app-registry/pull/89)
