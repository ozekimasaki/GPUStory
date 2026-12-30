# Configuration

## Storybook configuration

StoryCanvas discovers the nearest `storycanvas.config.ts` or `.storybook/main.ts` by walking upward from the working directory. At the same project root, the standalone config takes precedence. `--config` selects a file explicitly, relative to `--root` or the working directory, without falling back to another config. It must resolve inside the project root; an outside path is rejected rather than resolving story paths against a mismatched root.

The config's `stories` globs, `staticDirs`, `refs`, `docs.autodocs`, `base` and `viteFinal` configure development and static builds. Story and static-directory paths are resolved relative to the configuration directory, then story globs are normalized to project-root paths. An explicitly empty `stories: []` remains empty rather than enabling default globs. Changes to the config and its imported dependencies restart the development server.

Supported story inputs are native `*.story.tsx`, CSF `*.stories.tsx`, generated `*.story.json` and supported docs files. If the first screen says no stories are registered, check the glob and that the matching files export stories. If a search has no matches, clear its query and tags instead.

## CLI projects

The checkout's CLI can initialize, serve and build another project without replacing its HTML entry. The target directory must already exist and resolve React and ReactDOM. Initialization writes only a configuration file; it does not install dependencies or create components.

```sh
node /absolute/path/to/GPUStory/cli/storycanvas.mjs init --root /absolute/path/to/project
node /absolute/path/to/GPUStory/cli/storycanvas.mjs dev --root /absolute/path/to/project
node /absolute/path/to/GPUStory/cli/storycanvas.mjs build --root /absolute/path/to/project --out storybook-static --base /catalog/
```

`init` reuses an existing discovered configuration. `dev` accepts `--config` and `--port`, defaults to loopback port 5174 and fails rather than silently choosing another port. `build` accepts `--config`, writes `index.json` and `404.html`, copies configured static directories and preserves existing output files. Use a dedicated output directory: stale assets are not removed automatically. The project root and its ancestors are rejected as output destinations.

For `build`, `--base` is the static deployment prefix. For operation commands such as `describe` and `capture`, `--base` is the development-server URL. Set `STORYCANVAS_REPO_DIR` to the target project root for MCP and operation commands so they read that server's token and use its workspace.

The local archive is a distribution candidate named `@ozekimasaki/storycanvas`, not a published npm release. Publication remains disabled in the package manifest until explicitly approved.

## Development environment

Set variables in a local `.env.local` or the server's environment, then restart the dev server. Do not commit credentials. `.env.example` documents the optional settings.

| Variable | Default | Purpose |
| --- | --- | --- |
| `STORYCANVAS_ALLOW_WRITE` | off | Write to approved project-relative roots |
| `STORYCANVAS_ALLOW_SCAFFOLD` | off | Create stories, variants and components; also requires WRITE |
| `STORYCANVAS_ALLOW_CODE_GEN` | off | Generate TSX / edit generated code; stronger operations also require WRITE and SCAFFOLD |
| `STORYCANVAS_ALLOW_EVAL_PAGE` | off | Execute explicitly authorized page-side JS |
| `STORYCANVAS_ALLOW_EVAL_NODE` | off | Execute explicitly authorized server-side JS |
| `STORYCANVAS_EVAL_PAGE_MODE` | `worker` | DOM-free worker with timeout termination; `dom` is explicit opt-in and can block the main thread |
| `STORYCANVAS_WRITE_ROOTS` | `src/stories/generated,src/components/generated,out` | Allowed write roots |
| `STORYCANVAS_EXPORT_DIR` | `out/exports` | Export destination |
| `STORYCANVAS_ALLOW_ORIGINS` | localhost / 127.0.0.1 on 5174 | Additional accepted request origins; authentication is still mandatory |
| `STORYCANVAS_FETCH_ORIGINS` | empty | Additional origins for generated JSON-story fetch/navigation |
| `STORYCANVAS_AUDIT` | off | Record write and eval operations |

The development server binds to `127.0.0.1:5174`. Every `/__storycanvas/` request requires a per-server token; Origin, when present, must be accepted, and Host must be loopback on the actual server port. Forwarded headers do not grant trust. The browser bridge and Node clients attach the token automatically. `.storycanvas/agent-token-<port>` is private and must not be shared or served. A static build contains no token and has no dev-server API.

## MCP / CLI environment

- `STORYCANVAS_URL`: local development URL, default `http://localhost:5174`.
- `STORYCANVAS_REPO_DIR`: project root containing `.storycanvas/agent-token-<port>`; defaults to the working directory. Token lookup walks upward from that directory, so a nested working directory finds its project's token. Set this when launching from another checkout or when the lookup misses.

MCP is an external-agent control interface, not a model API integration. It does not require an API key.

## Optional in-app AI

`STORYCANVAS_AI_BASE_URL`, `STORYCANVAS_AI_MODEL` and `STORYCANVAS_AI_API_KEY` configure an OpenAI-compatible service. The corresponding `OPENAI_*` variables are fallbacks. With no service configuration, the panel uses mock responses. A local endpoint may run without a key; external services may incur charges.

Keys are read only by the dev server, not by the browser or static bundle. This panel operates the canvas; it does not edit code or create stories. These optional settings are unrelated to MCP verification.

## Common URL parameters

| Parameter | Purpose |
| --- | --- |
| `mode=auto\|gpu\|dom` | Select renderer; default auto |
| `q=button` / `tags=glisse,stress` | Search and AND-tag filtering |
| `path=/story/<id>` | Focus a story |
| `cap=300` | DOM rendering cap |
| `edit=1` / `snap=0` | Editing mode / disable snapping |
| `animated=1` | Include animated variants |
| `n=1000` / `bench=1` / `vrt=100` | Synthetic instances / benchmark / VRT |
| `lod=1` | Enable optional overview placeholders |

See [known limitations](limitations.md) before interpreting GPU, snapshot or benchmark output.
