# Verification

## Node-only checks

Use Node 24 and install the lockfile dependencies:

```sh
npm ci
npm test
npm run typecheck
npm run build
npm run verify:origin
npm run verify:export
npm run verify:export-static
```

`npm test` runs unit tests, contract/reference freshness checks and test-hygiene lint. Security integration uses a real local Vite server on 5196 and cleans it up. Static/export checks do not require a browser. The CI workflow runs this Node-only subset; it does not claim GPU or live-agent coverage.

On 2026-12-24, Node 24.22.3 passed all 133 unit tests, contract/reference checks, test-hygiene lint, type checking, build, origin security integration, all 10 export formats and 17 static-export checks. The build still reported chunk-size and mixed static/dynamic import warnings. These are local results, not evidence of a remote CI run.

On 2026-12-25 after the release-audit fixes, Node 24.22.3 passed all 139 unit tests, contract/reference checks, test-hygiene lint, type checking, origin security integration on 5196 and the local archive gate with all 14 checks (`files`: 257). The archive gate recompiled the browser entry and Node runtime, exercised the installed CLI, MCP transport, browser entry, authenticated HTTP and static export, and preserved the consumer entry. Regression tests cover a symlinked or non-directory `.storycanvas` root or subpath and audit file, snapshot writes and purges through symlinked storage, an explicit `--config` outside the project root, and nested-directory token lookup with an actionable missing-token error. The existing build warnings for mixed static/dynamic imports and chunks over 500 kB remain. The Node-only checks (`npm test`, `typecheck`, `build`, `verify:origin`, `verify:export`, `verify:export-static`) passed again after these changes. A full serial rerun of all 29 browser suites also passed with explicit `ok: true` result markers, including `verify:mcp`, `verify:eval`, `verify:authoring`, `verify:session`, the accessibility and target-size gates, and `verify:lod` (median idle CPU 9.9%). The formal KPI series was not part of that rerun and remains a release gate; two later quiet-host attempts measured VRT samples below the unchanged 10,000 ms target but hung the renderer on repeated full-catalog GPU reloads before five samples completed (see [performance](performance.md)). A fresh copy of the current working tree (excluding local build, token and env artifacts) also passed offline `npm ci` (343 packages), `npm test`, `typecheck`, `build`, `verify:origin`, `verify:export` and `verify:export-static`; its log is `rerun-clean-source.log` outside the repository.

On 2026-12-25 after the performance changes, Node 24.22.3 passed 142 unit tests, contract/docs checks, test-hygiene lint, type checking, build, origin security on 5196 (`ORIGIN_GUARD ok:true`, rotation and five private paths), all 10 export formats, all 17 static-export checks, `verify:ui-phase2` (no console errors, warnings, bad responses or failed requests) and `verify:a11y` (no failures, errors or bad responses). `npm run verify:package` also passed all 14 checks against a fresh archive install (258 files); a manual JSON-RPC probe of `claude-plugin/storycanvas-mcp.mjs` from that consumer directory, without `STORYCANVAS_REPO_DIR`, resolved the installed package and listed all 30 tools. After the review fixes to selection-ring cleanup and VRT failure reset, `npm test` (142 tests), type checking, build, `verify:ui-phase2` and `verify:a11y` passed again, and the local package gate passed again (258 files); logs are outside the repository. A full DOM benchmark attempted while the browser throttled requestAnimationFrame to 10 fps on an empty tab was excluded as an environment result; see [performance](performance.md).

On 2026-12-30, after adding per-sample GPU teardown (`__scCanvas.destroy()` between fresh-tab VRT samples), two quiet-host `verify:kpi --series=canvas` runs completed all five VRT samples and all three DOM 300 samples with zero console errors, bad responses or failed requests. VRT medians 4,748 / 5,127 ms pass the unchanged 10,000 ms target; DOM medians 49.4 / 48.4 fps fail the unchanged 60 fps target, so the canvas series status is `fail`. The functional-gate portion after the DOM bench still hangs on the long-lived tab's first GPU mount; those behaviors are covered by `verify:ui-phase2`. Evidence is in `GPUStory-verify/kpi-release-20261230-quiet2/` and `-quiet3/` outside the repository; see [performance](performance.md). A serial re-run of the driver-dependent suites (empty-state, controls, a11y, ui-phase2) after the shared ego-driver refactor passed with zero console errors or failed requests. The empty-state keyboard-focus check was made robust to password-manager extensions injecting extra tab stops: it now Tabs to the clear button (bounded) instead of a fixed Tab/Shift+Tab, keeping the strict `:focus-visible` assertion; the 1600 px screenshot shows the focus ring on the button. A full serial push-gate run of the remaining 25 browser suites on the current code passed (capabilities, mcp, eval, authoring, session, target-size, csf, locale, storybook, nav, toolbar, interactions, docs, addons, view-text, refs, export-ui, dynamic, delete, export-stale, build, export-snapshot, lod, plus drill and preview-api after fixes), with `tsc --noEmit` and `vite build` exit 0. drill's Escape-pop check passed in isolation (a serial-run flake); preview-api's mobile `?` shortcut check was made robust to the first story re-autofocusing an input after Escape clears the query (longer settle + blur before `?`, unchanged dialog assertion) and passed twice.

## Local package candidate

```sh
npm run verify:package
```

This local gate builds and packs the checkout, installs the archive into a fresh sibling-directory consumer using the npm cache with normal lifecycle scripts enabled, and exercises the installed bins, package exports, MCP schemas and transport, authenticated HTTP, browser-entry dependency pre-bundling, static export and catalog builds. It starts and closes its own strict loopback server on 5174; stop your existing server first. An offline cache miss is a failed check, not a consumer-install pass.

The gate leaves the isolated consumer and `package-check.json` outside the repository for inspection. It does not publish npm packages, activate host plugins, test an autonomous LLM or establish rendered UI quality. Node-side distribution entries are compiled JavaScript; consumer code does not depend on Node stripping types under `node_modules`.

On 2026-12-24, Node 24.22.3 / npm 11.19.1 installed a local archive with lifecycle scripts enabled and exercised the installed CLI's 30 tools and non-overwriting `init`. A separate clean source copy passed offline `npm ci`, prepared all four Node runtime entries and exposed the same 30 tools. The evidence files are `package-lifecycle.json` and `source-install.json`. These checks cover the local npm cache, not a public registry or Git dependency installation.

The installed archive was also driven through the browser at 375, 1600 and 1920 CSS px: Controls reset, no-match search and Space-key clear, and focused GPU Filmstrip recording/preview. Screenshots were opened as images; recorded diagnostics had no console errors or failed requests. See `package-ui-final.json`, `package-controls.json` and `package-search.json` outside the repository. This is focused installed-UI coverage, not the full browser suite. Enter-key activation remains unverified: the browser driver did not activate an independent native button with Enter either (`keyboard-probe.json`).

## Local browser checks

The current harness uses the installed ego lite browser and `ego-browser` CLI. It does not start Puppeteer or a separate Chrome instance. Before using it, read the matching installed guide with `ego-browser skill`.

```sh
npm run dev
# In a second terminal:
npm run verify:capabilities
npm run verify:mcp
npm run verify:eval
npm run verify:authoring
npm run verify:session
npm run verify:a11y
npm run verify:target-size
npm run verify:empty-state
npm run verify:ui-phase2
```

`npm run` lists the remaining `verify:*` suites. Run all applicable browser suites serially before release so they do not race for the same task space or mutate fixtures simultaneously. Keep port 5173 untouched. Some suites start their own temporary servers and restore generated fixtures.

On 2026-12-24, a fresh serial source run passed empty-state, session restoration, export-snapshot, target-size and accessibility verification with explicit success markers and successful task cleanup. The target-size run passed 48 states, and the accessibility run reported no gate failures, console errors or failed app requests. This covers five suites, not the full release suite. The accessibility shell, clean-story and intentional-violation screenshots, plus representative target-size screenshots, were opened as images.

On 2026-12-25, `verify:mcp` also passed against the source dev server: all ten checks returned true, including `pinFits` with a 20×20 px client/scroll area, and `.marks/marks.json` was restored to `[]`.

On 2026-12-25, `verify:capabilities` passed all 14 checks on a temporary server with write, scaffold, code generation and eval disabled; the page/runtime contract matched all 30 tools and rejected stale protocols, foreign origins and disabled operations. `verify:eval` passed all 26 checks after its allowed-origin probe was corrected to fetch the server root instead of the nonexistent `/capabilities` route; the probe fix changed only the test target. `verify:authoring` passed all 14 checks, including created-story registration, variant hot reload, write and overwrite guard, code-generation-off errors and dry-run editing. Its cleanup was narrowed to remove only its own port token instead of the whole `.storycanvas` directory, preserving active 5173/5174 server tokens and export snapshots; generated stories, exports and write outputs were removed afterward. See `authoring.png`, `capabilities.png`, `eval-dom.png` and `eval-worker.png` outside the repository.

A later serial source run on 2026-12-25 passed `verify:csf` (47 cells, no failures or errors), `verify:locale`, `verify:storybook`, `verify:nav`, `verify:controls`, `verify:toolbar`, `verify:interactions`, `verify:docs`, `verify:addons`, `verify:view-text`, `verify:refs`, `verify:preview-api`, `verify:export-ui` (all 10 formats), `verify:dynamic`, `verify:delete`, `verify:export-stale`, `verify:build`, `verify:ui-phase2` (nine checks), `verify:drill` and `verify:lod` (LOD placeholder active and drained, idle CPU median 8.4%). `verify:build` first failed with `spawn node ENOENT` because the browser helper environment has only the system PATH; it now invokes the build CLI with the launcher's Node path, and the rerun passed static index, base-path, SPA fallback, deep-link and diagnostics checks. `verify:origin` (token rotation, private paths), all 10 `verify:export` formats and all 17 `verify:export-static` checks also passed. These results cover the listed suites; the formal performance series remains a release gate.

`verify:empty-state` checks no-match, visible keyboard focus, Space-key clear and an empty runtime story registry at 375, 1600 and 1920 CSS px. It checks card occlusion and viewport bounds, closes the intentionally overlaid narrow sidebar by keyboard, and restores stories through the production loader. The 2026-12-24 rerun passed all nine state checks with no console errors, warnings or failed requests. All six screenshots were opened as images; a browser-extension sign-in popup still covered part of the toolbar despite clicking outside it. The empty cards and focus ring were visible, but these images do not establish an unobscured whole-screen visual pass. This is not proof of discovering a project whose configuration matches no files.

`verify:target-size` covers all dock tabs, the More menu, seven floating plugins and the shortcuts dialog at 375×812, 1600×900 and 1920×900. It applies viewport dimensions after navigation and checks the actual dimensions, target sizes and panel bounds. Checkbox/radio labels may provide the target area. It waits for activation work to finish and closes each floating panel through its own close button; activating a measurement plugin again starts another measurement. The 2026-12-24 run passed all 48 states with no console errors or HTTP failures; screenshots were inspected. This does not prove every control is unobscured or replace the formal performance series.

`verify:ui-phase2` replaces the old machine-specific shell script. It exercises Inspector selection/drill/Escape, Filmstrip recording, VRT baseline save/compare and LOD/refraction through the running app. Baselines use a unique per-run label; cleanup removes only that label's files. Its shell entry point delegates to the same strict runner.

Every browser `run` must return an explicit boolean `ok`. Missing/malformed markers, `ok: false`, nonzero child exit or cleanup failure reject the run. Success is not inferred from exit status alone. Task cleanup happens in a new browser round after success; failures preserve the task for diagnosis. Suites that install the shared diagnostics collector fail on page errors, bad HTTP responses and non-canceled failed requests in `badResponses`: accessibility, addons, static build, controls, CSF, docs, empty-state, interactions, KPI functional gates, locale, manager-nav, preview API, refs, storybook-model, target-size, toolbar and UI phase 2. The other browser suites (`authoring`, `capabilities`, `eval`, `session`, `delete`, `dynamic`, `view-text`, `drill`, `export-snapshot`, `export-stale`, `export-ui`, `agent-mcp` and `verify:lod` via `scripts/spike-lod2.mjs`) check their own assertions and do not install the collector, so their pass does not claim zero console errors or failed requests. Console warnings and canceled failed requests are recorded in diagnostics for inspection but are not part of any suite's success predicate, and older evidence files may omit them; do not treat a pass as a zero-warning result unless its recorded evidence says so.

Evidence defaults to the sibling `GPUStory-verify/` directory. Override with `STORYCANVAS_VERIFY_OUT`; override the default app URL with `STORYCANVAS_URL`. Do not commit screenshots, logs, credentials, baselines or temporary test outputs. `.marks/` is ignored, so annotations stay local; verification should still remove only the marks it created.

## Visual and accessibility gates

Open screenshots as images and inspect the changed UI at narrow, standard and wide sizes. Check focus, each panel, no-story and no-match states, long content, clipping and overflow. Console errors and failed app requests must be zero.

The accessibility gate uses WCAG 2 A/AA and WCAG 2.1 A/AA tags in visible DOM. It excludes only the intentionally broken `demo/a11y` / `violations` variant; clean frames and shell must have no violations. The shell target-size gate requires at least 32 CSS px in both axes, including opened panel controls. Native checkbox/radio labels may provide the hit area. These gates do not establish complete WCAG conformance.

## Live external-agent gate

Using an actual LLM with the registered MCP tools, perform `describe_canvas` → `find` → `select_story` → `add_mark` → `capture`. Discover targets from results, confirm the mark in the rendered UI, and inspect a nonempty PNG. Record the transcript and images outside the repository. A scripted SDK client is a separate transport test, not this gate. No paid API call or in-app AI configuration is required.

On 2026-12-25, a model-guided temporary stdio MCP exercise ran against the installed archive in an isolated consumer. The main assistant read each result and chose the next tool call: `describe_canvas` → `find` → `stories` → `select_story` → `add_mark` → `capture` → `marks` → `unmark`. `find` returned the consumer card; `add_mark` added a long Japanese annotation; `capture` returned a 477,308-byte 1360×1008 PNG that was opened; `marks` returned the persisted record with the full text; the browser rendered the pin, reload restored it, and `unmark` removed only that mark. Recorded browser diagnostics had no console errors, warnings or failed requests. Transcript, images and JSON are in `GPUStory-verify/live-mcp-*` outside this repository. This exercised model-guided tool selection over an actual temporary client connection to the installed MCP server. It did not verify Qoder/Claude registered-plugin discovery, host-native MCP activation or an autonomous agent in a host UI. No paid API or persistent registration was used.

The same exercise exposed and verified a mark-rendering fix. The bridge passed the entire annotation as both gpucanvas pin `label` (badge text) and `text` (native hover title); a long Japanese annotation measured a 20×20 px client area with 31×460 px scroll bounds. Passing only `text` kept the full hover title and measured 20×20 with no overflow before and after reload (`live-pin-red.json`, `live-pin-green.json`, `live-pin-reloaded.json` and corresponding PNGs). `scripts/verify-agent-mcp.mjs` now checks pin title presence and overflow with a long annotation (`pinFits`), and The complete `verify:mcp` source suite passed after that assertion. The 2026-12-30 quiet-host formal canvas series completed all VRT and DOM samples (VRT passes, DOM fails the unchanged target); see [performance](performance.md).

Actual PR comment verification is a separate, approval-gated operation: draft → explicit approval → post → verify. Creating/closing PRs or deleting comments also needs authorization.

## Independent review

An independent release audit on 2026-12-25 found no release-blocking bug and reported six issues: a PR-comment safety contradiction in the quickstart, overstated browser diagnostic gating documentation, `.storycanvas` symlink and directory validation, explicit `--config` paths outside the project root, nested-directory token lookup, and stale TypeScript type-stripping claims in plugin documentation. A focused re-review then found that symlinked subpaths inside `.storycanvas` (snapshots, audit log) and the blanket diagnostic-gating paragraph still needed correction. All findings were addressed with regression tests where applicable: private storage rejects symlinks along the full path and uses no-follow writes, and the diagnostic paragraph now lists the suites that actually install the collector. A separate comment review also identified narration banners that were removed while contract, security and upstream-API comments were kept. A further independent read-only review on 2026-12-30 of the performance/verification diff (selection-ring zoom sync, per-sample GPU teardown, KPI failure-path handling, empty-state/preview-api test-robustness fixes) found no real defects; two robustness nits were addressed: best-effort `destroy()` on failed samples too, and writing the failure JSON even if diagnostics collection throws.

## Release criteria

Run all applicable `verify:*` suites, Node checks and the [quiet-host performance protocol](performance.md). Do not raise failed thresholds or count inconclusive measurements as passes. Obtain an independent review of the diff and evidence before declaring completion. Report unverified host installation, external-service operations and npm consumer installation explicitly.

Release status (2026-12-30): the Stage A public source release was committed and pushed and the GitHub repository made public with explicit approval; the node-only CI workflow passed on ubuntu, and a fresh public clone passed `npm ci`/`npm test`/typecheck/build. Stage B was published to npm as `@maigo999/storycanvas@0.1.0` (the logged-in npm account's scope; the earlier `@ozekimasaki` name was renamed because that scope belongs to a different account). A fresh consumer install from the registry succeeded and the installed MCP server listed all 30 tools. The working tree is at 0.1.1 (next version). Registered host-plugin/MCP activation and the real PR comment remain approval-gated and were not performed.

## Vite 8 rerun (2027-01-01)

The toolchain was upgraded to Vite 8 (Rolldown-based) with `@vitejs/plugin-react` 6. Vite 8 resolves `import.meta.glob` keys relative to the importer instead of the project root, so the virtual-module loader normalizes keys back to root-relative paths before they become story `sourcePath`; without this, snapshot fingerprinting hashed an empty string and source invalidation silently stopped working. All gates were re-run on this code: the Node suite (unit tests, contract/docs currency, hygiene, typecheck, build), the full serial browser gate (every functional `verify:*` suite), and the installed-package gate. `verify:package` now spawns the installed dev server on an auto-detected free port so it no longer collides with a running repository dev server; its assertions are unchanged. The quiet-host KPI series result for this build is recorded in [performance](performance.md).
