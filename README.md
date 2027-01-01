<p align="center">
  <img src="docs/assets/og.png" alt="StoryCanvas — an infinite, GPU-rendered catalog of your UI component states" width="100%">
</p>

# StoryCanvas

**See every state of every component at once.** StoryCanvas lays your whole UI catalog out on an infinite, GPU-accelerated canvas — each component rendered live across its themes, widths and locales — so you can explore, compare, diff and capture variants side by side instead of clicking through one story at a time. An external AI agent (or you, via CLI) can drive the same canvas over MCP.

日本語: StoryCanvas は、UI コンポーネントの全状態（テーマ×幅×ロケール）を無限キャンバスに並べて一度に見られるツールです。GPU レンダリングで軽量に動作し、MCP/CLI から AI エージェントが操作できます。

[![npm](https://img.shields.io/npm/v/@maigo999/storycanvas)](https://www.npmjs.com/package/@maigo999/storycanvas)
[![CI](https://github.com/ozekimasaki/GPUStory/actions/workflows/ci.yml/badge.svg)](https://github.com/ozekimasaki/GPUStory/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<p align="center">
  <img src="docs/assets/overview-gpu.png" alt="The infinite canvas showing many component variants across themes and widths" width="100%">
</p>

## What it is

- **An infinite canvas of live component states.** Every story is expanded into a grid of cells — one per variant × theme × width × locale — rendered as real, interactive components, not static thumbnails.
- **GPU rendering.** Built on [`gpucanvas`](https://www.npmjs.com/package/gpucanvas) (Chrome HTML-in-Canvas / WebGPU). Unsupported browsers fall back to DOM rendering automatically.
- **Visual regression & capture.** Snapshot any view, diff against a baseline, and record a filmstrip of an interaction.
- **Agent-operable.** 30 MCP tools (`view`, `find`, `capture`, `add_mark`, `select_story`, `export`, …) let an LLM or script navigate, annotate and export the catalog. No model API key is needed for MCP access.
- **Storybook-compatible.** Reads CSF `*.stories.tsx`, native `*.story.tsx` and JSON stories; works with your existing `.storybook/main.ts`.
- **Export anywhere.** Turn a captured story into framework source (React/Vue/Svelte/Angular/ASTRO/HTML) or a self-hostable static catalog.

<p align="center">
  <img src="docs/assets/focused-cell.png" alt="Zoomed into a single glass button variant" width="70%">
</p>

## Quick start

Published on npm as [`@maigo999/storycanvas`](https://www.npmjs.com/package/@maigo999/storycanvas). Node ≥ 22.18 (24 recommended).

```sh
npm install @maigo999/storycanvas
npx storycanvas init     # create a config in your project
npx storycanvas dev      # serve your stories on :5174
```

Or run from source:

```sh
git clone https://github.com/ozekimasaki/GPUStory.git
cd GPUStory
npm ci
npm run dev              # http://localhost:5174
```

Open `http://localhost:5174`. The GPU path needs a compatible desktop Chrome (157+); otherwise it falls back to DOM (`?mode=dom`). Edit `.storybook/main.ts` (or `storycanvas.config.ts`) to select story globs.

**Keys:** `/` search · `f` fit · `e` edit · `Esc` clear. DOM mode caps at 300 cells; use search/tags for bigger catalogs.

## Drive it with an agent (MCP / CLI)

Keep the dev server and a browser tab open. **No model API key required.**

```sh
npx storycanvas-mcp                 # stdio MCP server for any host
npx storycanvas tools               # canonical tool schemas
npx storycanvas find Button --limit 10
npx storycanvas capture view --out /tmp/view.png
```

Register the MCP server in Claude/Qoder, or use the bundled [plugins](docs/plugins.md). File writing, code generation and eval are **off by default**; `pr_comment` is a dry-run draft unless you explicitly post. See the [MCP tool reference](docs/mcp-tools.md).

## Static catalog

```sh
npx storycanvas build --out out/storybook
```

Produces a self-hostable static catalog (index + assets), without dev-server APIs, tokens or MCP control.

## Documentation

- [Configuration](docs/configuration.md) · [MCP tools](docs/mcp-tools.md) · [Plugins & agents](docs/plugins.md)
- [Verification & release gates](docs/verification.md) · [Performance](docs/performance.md) · [Limitations](docs/limitations.md)
- [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Japanese dev history](docs/phase-log.ja.md)

## Development checks

```sh
npm test && npm run typecheck && npm run build
npm run verify:origin
```

Browser suites use the ego lite / `ego-browser` harness; run them serially and inspect screenshots as images. The UI is currently Japanese.

MIT licensed.