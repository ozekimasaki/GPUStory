# StoryCanvas

An interactive UI catalog on an infinite canvas. Explore component states across themes, widths and locales, capture visual differences, and let an external agent operate the catalog through MCP or CLI.

GPU rendering uses gpucanvas 0.7.0 and Chrome HTML-in-Canvas. Unsupported browsers fall back to DOM rendering. The UI is currently Japanese.

## Quick start

This is a **source installation**, not a published npm runtime for arbitrary projects. Use Node 24 (minimum 22.18).

```sh
git clone https://github.com/ozekimasaki/GPUStory.git
cd GPUStory
npm ci
npm run dev
```

`npm ci` prepares the Node-side runtime used by MCP and CLI. After changing its source, run `npm run build:runtime` before invoking either directly.

Open `http://localhost:5174`. For DOM rendering, open `http://localhost:5174/?mode=dom`. The GPU path requires a compatible desktop Chrome (157 or later) with the required capabilities; feature detection selects the fallback.

Edit `.storybook/main.ts` to select story globs. The CLI also discovers `storycanvas.config.ts` and can initialize, serve or build a separate project; see [configuration](docs/configuration.md). Native `*.story.tsx`, CSF `*.stories.tsx` and generated JSON stories are supported. If no stories are registered, check the globs and matching exports. If only a search returns nothing, clear its query and tags.

Search with `/`, fit the canvas with `f`, toggle editing with `e`, and clear the current selection with `Esc`. DOM mode caps rendering at 300 instances by default; filter larger catalogs with search and tags.

## External agents: MCP and CLI

Keep the dev server running and its browser tab open. **No model API key is required for MCP access.** The optional in-app AI panel is a separate feature and uses mock responses when unconfigured.

From this checkout:

```sh
npm run mcp                         # stdio server for an MCP host
node cli/storycanvas.mjs tools       # canonical tool schemas
node cli/storycanvas.mjs describe
node cli/storycanvas.mjs find Button --limit 10
node cli/storycanvas.mjs capture view --out /tmp/storycanvas.png
```

`STORYCANVAS_URL` selects the local server. Token lookup walks upward from the working directory for `.storycanvas/agent-token-<port>`; set `STORYCANVAS_REPO_DIR` to the absolute project root when launching from another checkout or when the lookup misses. Browser and Node clients authenticate automatically; never share the private token files.

See [plugins and external agents](docs/plugins.md) for host configuration and [MCP tools](docs/mcp-tools.md) for the generated protocol reference. File writing, code generation and eval are disabled by default. `pr_comment` defaults to a dry-run draft; only an explicit `dryRun: false` posts. Show the target and body, and obtain explicit approval before posting.

## Static catalog

```sh
npm run build:storybook -- --out out/storybook
```

The static catalog includes the story index and assets, but not dev-server APIs, authentication tokens or MCP control. See [configuration](docs/configuration.md) for base paths and composition.

## Documentation

- [Configuration](docs/configuration.md)
- [MCP tool reference](docs/mcp-tools.md)
- [Plugins and external agents](docs/plugins.md)
- [Verification and release gates](docs/verification.md)
- [Performance measurements](docs/performance.md)
- [Known limitations](docs/limitations.md)
- [Japanese development history](docs/phase-log.ja.md) — historical results, not current release claims
- [Contributing](CONTRIBUTING.md) / [Changelog](CHANGELOG.md)

## Development checks

```sh
npm test
npm run typecheck
npm run build
npm run verify:origin
```

Browser suites require the installed ego lite / `ego-browser` harness. Run them serially and inspect screenshots as images; passing types or build output alone does not establish UI quality. Historical performance targets remain unmet until a valid rerun proves otherwise. See the [verification guide](docs/verification.md) for the full local gate and remaining approval-dependent checks.

MIT licensed.
