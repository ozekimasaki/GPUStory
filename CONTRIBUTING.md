# Contributing

Use Node 24 and `npm ci`. Run `npm run dev` on port 5174. Do not stop a process on 5173 to make a test pass.

Before proposing changes:

```sh
npm test
npm run typecheck
npm run build
npm run verify:origin
npm run verify:export
npm run verify:export-static
```

For UI or behavior changes, also run the relevant browser suites and the [release gates](docs/verification.md). Capture the changed screen, open the images, and check narrow, standard and wide sizes. Keep evidence outside the repository and state what remains unverified.

Keep gpucanvas imports inside `src/canvas/`. Preserve the operation-only in-app AI boundary; never put model keys or private dev tokens in browser payloads, storage or build output. File writes and eval must remain explicit opt-ins.

Tool definitions live in `src/core/tools.ts`. After changing them, run `npm run gen:contract`, review the contract and generated MCP reference, then run `npm run check:contract`. Browser verification functions must return an explicit boolean `ok`; do not weaken assertions or raise performance thresholds to hide failures.

Do not include local annotations, credentials, generated exports, baselines, screenshots or logs in a contribution. `.marks/marks.json` is currently tracked: preserve existing data and restore only test-created changes.

Obtain an independent review of the diff and verification evidence. External PR comments, remote pushes, visibility changes and publication are separate approval-dependent actions, not part of running the local checks.
