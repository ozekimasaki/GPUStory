# Changelog

## Unreleased

- Require authenticated loopback requests across development APIs, including agent queues, marks, AI and baselines. Tokens are private, per-server and excluded from static builds.
- Default explicitly enabled page eval to a DOM-free worker; retain DOM mode only as an explicit opt-in.
- Reject verification without an explicit boolean result and valid success marker. Capture both output streams and finish browser tasks in a separate successful round.
- Distinguish no registered stories from unmatched filters. Add shell target-size and whole-screen AA verification.
- Provide an English source-install quickstart and operation guides; preserve Japanese development history separately.
- Generate the MCP reference from the shared contract and read the MCP server version from the package.
- Discover standalone or Storybook configuration and provide non-overwriting `init`, loopback `dev` and static `build` CLI commands for consumer projects.
- Load consumer stories, docs, previews and assets through a portable Vite runtime; restart on configuration dependency changes and refresh generated stories immediately.
- Fingerprint snapshots against the actual runtime dependencies and both runtime and consumer stylesheets.
- Include runtime templates and build dependencies in the local package candidate; preserve source and installed-package plugin discovery.
- Compile Node-side distribution entries to JavaScript and verify actual archive installation, installed CLI/MCP execution and consumer builds.
- Record browser warnings and failed requests, including cancellations, alongside console errors and HTTP failures.
- Scan the packaged browser entry explicitly so installed consumers receive pre-bundled React DOM instead of raw CommonJS.
- Use an explicit test-file glob for Node 24 test discovery.
- Render pin annotations with gpucanvas's native hover title instead of overflowing the badge; add a pin-bounds regression check to the MCP browser harness.
- Exercise an installed archive through a model-guided temporary stdio MCP session, including long Japanese annotations, reload restoration and browser diagnostics.
- Pass the capabilities, eval and authoring browser suites, with authoring cleanup limited to its own port token so concurrent dev-server tokens and export snapshots remain intact.
- Pass the remaining functional browser suites, including CSF, locale, controls, toolbar, interactions, docs, addons, refs, preview API, export UI, delete, static build, UI phase 2, drill and LOD; run the build verification through the launcher's Node path so it does not depend on the browser helper's PATH.
- Record a quiet-host formal canvas KPI attempt: the 14,278 ms warmup exceeded the unchanged 10,000 ms target and the first measured sample timed out, so no formal samples were recorded.
- Reject symlinked or non-directory `.storycanvas` roots and subpaths before development-server startup and during snapshot/audit access, use no-follow private-file writes, and report token-storage failures instead of throwing from a listen callback.
- Reject explicit `--config` paths outside the project root, and resolve the per-port MCP/CLI token upward from nested working directories with an actionable missing-token error.
- Re-run all 29 browser suites after the security, documentation and comment changes; each passed with an explicit success marker, and `verify:lod` measured a 9.9% median idle CPU.
- Correct PR-comment and compiled-runtime documentation, state exactly which browser suites install diagnostic gating, remove narration comments and complete an independent release audit with all reported issues addressed.

- Register `--gpucanvas-zoom` as non-inherited so gpucanvas camera updates no longer recalculate style for thousands of descendants, and keep selection/hover ring widths constant on screen by syncing the zoom onto outlined elements only.
- Scope VRT mutations to the requested cells instead of the whole catalog, and record VRT timing and per-waypoint benchmark breakdowns for diagnostics.
- Pass the Node-only gates after the performance changes (142 unit tests, contract/docs checks, typecheck, build, origin security, 10 export formats, 17 static-export checks), `verify:ui-phase2`, `verify:a11y` and the 14-check local package gate (258 files).
- Record two quiet-host formal canvas attempts after the performance changes: completed VRT samples were 5.9–7.9 s (below the unchanged 10,000 ms target), but repeated full-catalog GPU reloads hung the renderer before five samples and before the DOM bench, so the series still fails and is documented as an open reliability issue.
- Release GPU resources between KPI samples by calling `__scCanvas.destroy()` in a fresh tab per sample (tab close/navigation does not run React unmount), and compute the perf medians/gates right after the DOM bench so a later failure cannot erase them. Two quiet-host series then completed all five VRT samples (medians 4,748 / 5,127 ms, passing the unchanged 10,000 ms target) and all three DOM 300 samples (medians 49.4 / 48.4 fps, failing the unchanged 60 fps target); the canvas series fails on DOM and the long-lived tab's functional GPU mount remains an open reliability issue.
- Make the empty-state keyboard-focus gate robust to password-manager extensions injecting tab stops (bounded Tab to the clear button, unchanged `:focus-visible` assertion), and re-validate the driver-dependent browser suites after the shared ego-driver refactor.
- Make the preview-api mobile `?` shortcut gate robust to the first story re-autofocusing an input after Escape clears the query (longer settle + blur before `?`, unchanged dialog assertion); complete the full serial browser push gate plus `tsc --noEmit` and `vite build` on the current code.

- Publish to npm as `@maigo999/storycanvas@0.1.0` (public GitHub source release plus registry package); a fresh registry consumer install verifies the installed bins and all 30 MCP tools.

- Upgrade the toolchain to Vite 8 (Rolldown) with `@vitejs/plugin-react` 6. Vite 8 emits `import.meta.glob` keys relative to the importer instead of root-absolute, which broke snapshot fingerprinting because story `sourcePath` escaped the repo root and hashed to an empty string; the virtual-module loader now normalizes glob keys back to root-relative paths.
- Make `verify:package` spawn the installed dev server on an auto-detected free port (parsed from its own startup output) instead of hardcoding 5174, so the gate no longer collides with a running repository dev server; assertions are unchanged.
- Re-run every gate under Vite 8: the Node suite (142 unit tests, contract/docs, hygiene), the full serial browser gate (all functional suites) and the installed-package gate pass. The first quiet-host KPI series to complete all sample stages passes VRT 100 (median 4,804 ms) and fails DOM 300 (median 50.3 fps) at Vite 7 parity, exposing two pre-existing open issues the earlier aborted series never reached: the stress layout yields 656/2,656 instances against the gate's 1,000/3,000 expectation, and the long-lived-tab mixed 1000 mount hang. See [docs/performance.md](docs/performance.md).

Registered-host external-agent validation and real external-service operations (real PR comment) remain approval-gated. The DOM 300 ≥60 fps target is still missed and documented; the VRT 100 target is met.
