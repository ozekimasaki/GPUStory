# External agents and plugins

## Prerequisites

Install source dependencies, start `npm run dev`, and open `http://localhost:5174` in a browser. Use Node 22.18 or later (Node 24 recommended). No model API key is needed for an agent to operate MCP tools.

For this checkout's catalog, use its root for `STORYCANVAS_REPO_DIR`. A plugin copied elsewhere needs either the source runtime or a locally installed package; the plugin itself does not bundle the runtime. npm publication remains disabled.

When serving another project through the CLI, its private token is in that project's root. Launch the installed MCP entry from that project, or launch the source entry with `STORYCANVAS_REPO_DIR` set to the project root. A copied plugin resolves the installed runtime from its working directory; set that directory to the consumer project.

## Claude Code

Load the source plugin for a session:

```sh
claude --plugin-dir /absolute/path/to/GPUStory/claude-plugin
```

The repository also contains `.claude-plugin/marketplace.json`, pointing to `claude-plugin/`. To install from an existing local checkout, run the following only when you intend to change Claude Code's persistent plugin configuration:

```sh
claude plugin marketplace add /absolute/path/to/GPUStory
claude plugin install storycanvas@storycanvas-marketplace
```

`claude plugin validate /absolute/path/to/GPUStory` and validation of its `claude-plugin/` directory check the manifests, packaged icon and source paths. These static checks have passed locally; installation and live activation have not been performed. The marketplace does not bundle a standalone StoryCanvas runtime.

Alternatively, supply a session-scoped MCP configuration, without modifying persistent settings:

```json
{
  "mcpServers": {
    "storycanvas": {
      "command": "node",
      "args": ["/absolute/path/to/GPUStory/claude-plugin/storycanvas-mcp.mjs"],
      "env": {
        "STORYCANVAS_REPO_DIR": "/absolute/path/to/GPUStory",
        "STORYCANVAS_URL": "http://localhost:5174"
      }
    }
  }
}
```

The launcher finds source through `STORYCANVAS_REPO_DIR`, its parent directory, then the current directory. If none contains the runtime, it resolves an installed `storycanvas` package from the current project. Package discovery does not change an explicitly configured workspace root; without one, this fallback uses the current directory for the dev-server token and workspace operations. Source and installed-package lookup have regression tests, but npm distribution, marketplace installation and live host activation must be verified separately; a valid manifest alone does not establish them.

## Qoder

Package the contents of `storycanvas/` as a local Plugin ZIP with `.qoder-plugin/plugin.json` at its root, then import it in Extensions. Configure `STORYCANVAS_REPO_DIR` if the plugin is outside the source checkout. The plugin supplies one operation skill and a stdio MCP declaration.

Actual Qoder installation, activation and tool discovery remain delivery checks, not assumptions based on the archive structure.

## Verify the connection

Ask the agent to call `capabilities`, then `describe_canvas`, `find`, `select_story`, `add_mark` and `capture`. It must discover IDs from tool output, not guess them. Confirm the mark appears on screen and the capture is a nonempty PNG. Keep a transcript and screenshot outside the repository.

The public schema is [generated from the contract](mcp-tools.md). A scripted SDK round trip verifies transport but is not evidence that an autonomous LLM completed the workflow.

## Safety

File writes, code generation and eval are opt-in. The in-app AI panel is operation-only and separate from the MCP tool surface. GitHub posting needs existing `gh` authentication: `pr_comment` defaults to a dry-run draft, so show the target and body and obtain explicit approval before an explicit `dryRun: false` call. Never create or expose credentials to make verification pass.
