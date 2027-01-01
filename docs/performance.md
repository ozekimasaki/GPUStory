# Performance

## Targets and historical evidence

The targets remain **VRT 100 < 10,000 ms** and **DOM 300 ≥ 60 FPS**. Do not relax them to turn a failed run green. A contended run is inconclusive, not a pass.

Historical local runs recorded in the [Japanese phase log](phase-log.ja.md):

| Date / phase | VRT median | DOM FPS median | Result |
| --- | ---: | ---: | --- |
| 2026-12-11 / accessibility | 11,308 ms | 57.6 | fail |
| 2026-12-11 / static catalog | 12,245 ms | 57.8 | fail; filmstrip heap +23 MB |
| 2026-12-11 / preview API | 11,564 ms | 56.1 | fail; filmstrip heap +17 MB |

These are historical measurements, not a new release benchmark. The last two runs were classified quiet under the existing load threshold. Baseline / HMR / filmstrip frame checks passed, but that does not override failed performance gates.

A previous comparison with 192 glisse instances measured approximately 110% renderer CPU versus 18% for stress-only content in an uncapped-rAF environment. Optional LOD placeholders reduced overview idle CPU to about 4.5%, at the cost of skeletal approximations. Per-instance rAF / ResizeObserver activity is a suspected contributor supported by that comparison, not a universal explanation for every regression.

## 2026-12-24 release check

The first formal canvas attempt stopped before recording its warmup: page navigation/readiness timed out, and failure screenshot capture then failed. The existing tab was recovered and its screenshot inspected. A result left in that tab is not a completed formal series and is excluded from release statistics. No DOM samples were recorded.

Failure JSON is now written before attempting a screenshot, so screenshot failures cannot hide the original error. Full-catalog VRT navigation and mount readiness allow up to 240 seconds; this does not change the measured VRT target of 10,000 ms.

The second formal canvas attempt also stopped before its warmup: mount readiness exceeded 240 seconds and the renderer stopped responding. Initial host load was 4.51 on 10 available cores (quiet under the existing 70% threshold). No formal VRT or DOM samples were recorded. Failure JSON preserved both the readiness error and the subsequent screenshot failure. The same tab recovered in DOM mode; this recovery is not a benchmark result. The full-catalog GPU release series remains unverified.

## 2026-12-25 fresh-tab startup diagnostic

A new agent-owned browser task loaded the full catalog at `/?mode=gpu&force=1` with no console errors or failed requests recorded during the initial 31-second diagnostic window. The layout contained 344 instances, the progressive mount probe reached completion at 78.7 seconds, and `pending` reached 0 with a recorded settle time of 11.8 seconds before later fluctuating between 0 and 9 alongside nonzero `needs` values. Host load was 8.77 on 10 cores (above the 70% threshold), so this was a contended startup diagnostic, not a KPI sample. It does not establish the cause of the earlier >240-second timeouts or satisfy the quiet-host release protocol.

## 2026-12-25 formal canvas attempt

`npm run verify:kpi -- --series=canvas` started at load 5.81 on 10 cores (ratio 0.58, quiet under the 70% threshold). The VRT 100 warmup completed with 344 instances and 192 glisse cells in 14,278 ms (`baselineMs` 1,344, `settleMs` 1,487, `afterMs` 1,093; 100 captured), which already exceeded the unchanged 10,000 ms target even though warmup is not a counted sample. Navigation for the first measured sample then timed out at 240,000 ms waiting for mount readiness, with the renderer ceasing to respond. No VRT or DOM measurement samples were recorded, so no median or FPS verdict exists. The recovered failure screenshot showed `pending=28`, `fps=9`, and 344 instances; it is preserved as failure evidence, not a benchmark result. The recorded status is `fail`; the full-catalog GPU release series remains unverified. Runner log, progress log, failure JSON and screenshot are in `GPUStory-verify/kpi-release-20261225-1613-canvas/` outside the repository.

## 2026-12-25 quiet-host canvas reruns after zoom-variable fix

Two quiet-host `npm run verify:kpi -- --series=canvas` attempts (1600×900, DPR 1, 344 instances, 192 glisse cells) ran after the performance changes:

- Attempt 1: warmup 7,267 ms; measured VRT samples 6,554 / 7,873 / 5,919 ms at load 4.35, 4.81 and 4.93 on 10 cores (all quiet). The fourth sample timed out after 120 s waiting for `window.storycanvasVrt`, during which the renderer stopped responding and screenshot capture failed.
- Attempt 2: warmup 4,606 ms; measured VRT sample 6,251 ms at load 3.41 on 10 cores (quiet). Navigation for the second sample timed out at 240,000 ms waiting for mount readiness with the renderer unresponsive.

All four completed measured VRT samples were below the unchanged 10,000 ms target, but neither run produced the required five samples or ran the DOM 300 bench, so the recorded status is `fail` and no median or FPS verdict is claimed. Repeated full-catalog GPU reloads hang the renderer before the series can finish; this is an open reliability issue, not a threshold result. Logs and `kpi-verify.json` are in `GPUStory-verify/kpi-release-20261225-final/` and `GPUStory-verify/kpi-release-20261225-final2/` outside the repository.

Separate single probes after those runs: three consecutive DOM-mode `?mode=dom&n=300&bench=1` reloads mounted in 1.39–1.69 s, so the reload hang observed in the formal runs is specific to repeated full-catalog GPU mode. One unthrottled DOM 300 bench probe (300 instances, mount 1,553 ms) reported 58.1 avg fps, p95 41.7 ms and 29.6% jank, still below the unchanged 60 fps target; it is a single probe, not the formal three-sample series.

## 2026-12-25 zoom-variable style-recalc diagnostic

gpucanvas writes `--gpucanvas-zoom` on the canvas world element on every camera update. Because custom properties inherit by default, every pan or zoom invalidated style for the full subtree. `src/styles/app.css` now registers `--gpucanvas-zoom` with `inherits: false`, and `src/canvas/selectionRing.ts` copies the current zoom onto the few elements that carry gpucanvas's selection/hover outline so ring width stays screen-constant (`calc(2px / zoom)` local). Selection ring widths were read at zoom 0.0704, 0.5 and 2 and matched the formula; zoom 5 is bounded by Chrome's 1px minimum outline width, the same as before this change. VRT mutations are also limited to the requested cells instead of the whole catalog.

In a local CDP diagnostic (not a formal KPI sample; its probe log was not saved as an artifact), a 2-second camera move reduced `RecalcStyleDuration` from 0.6303 s to 0.015 s with 304 style recalcs, and a pan microbenchmark moved from about 31 fps to 59–62 fps (p50 8.4 ms). Later the same browser began throttling requestAnimationFrame to 10 fps even on an empty `data:text/html` tab (p50 100 ms), so the full DOM 300 bench run in that state (12.5 fps, 100 ms p50) is a throttled environment result and is excluded. Formal VRT 100 and DOM 300 series remain unverified: later quiet-host runs completed VRT samples below 10,000 ms but hung the renderer on repeated full-catalog GPU reloads before five samples; see the section above.

## 2026-12-30 formal canvas series with per-sample GPU teardown

The repeated-load hang was isolated further. Loading the full catalog in a fresh tab per sample (closing the previous tab) let four consecutive loads complete but the fifth still wedged the renderer, so fresh tabs alone delay rather than remove the hang. The mechanism is that closing a tab or navigating does not run React unmount cleanup, so upstream `gpucanvas`'s `destroy()` / `device.destroy()` never fires and GPU resources accumulate in the shared GPU process. The harness now calls `window.__scCanvas.destroy()` after each sample (after the measurement, so timings are unaffected) and then closes the tab; with that teardown all six full-catalog loads (warmup + five samples) complete.

Two quiet-host `npm run verify:kpi -- --series=canvas` runs (1600×900, DPR 1, 344 instances, 192 glisse cells, initial load 5.17 and 3.2 on 10 cores) then completed the full VRT and DOM sample sets:

- Run A: warmup 5,301 ms; VRT 4,748 / 4,588 / 4,655 / 4,786 / 4,825 ms (median 4,748); DOM 300 49.7 / 49.2 / 49.4 fps (median 49.4).
- Run B: warmup 5,800 ms; VRT 5,127 / 5,685 / 4,588 / 5,174 / 4,938 ms (median 5,127); DOM 300 48.8 / 48.2 / 48.4 fps (median 48.4); DOM VRT 20 captured in 2,477 ms.

Both runs record zero console errors, bad responses and failed requests. The unchanged verdict is **VRT 100 passes** (medians 4,748 / 5,127 ms < 10,000 ms) and **DOM 300 fails** (medians 49.4 / 48.4 fps < 60 fps), so the canvas series status is `fail`. The perf medians and gates are now computed immediately after the DOM bench so they survive a later failure. The DOM limiter is glass backdrop-filter compositing across 300 live cells at overview zoom; per-waypoint probes show ~65–68 fps when zoomed in (few cells visible) versus ~35–49 fps at overview. This is a real fidelity cost, not a threshold to relax.

The functional-gate portion after the DOM bench (filmstrip, mixed 1000, idle, baseline HTTP, HMR) still hangs on the long-lived tab's first full-catalog GPU mount, so those gates are not completed by this series; the same behaviors are separately verified by `verify:ui-phase2`. The hang and the teardown requirement are open reliability limitations, not threshold results. Logs, `kpi-verify.json` and the VRT panel screenshot (full catalog rendered, 344/344) are in `GPUStory-verify/kpi-release-20261230-quiet2/` and `GPUStory-verify/kpi-release-20261230-quiet3/`; the fresh-tab-only probe is in `GPUStory-verify/kpi-release-20261230-quiet/`.

## 2027-01-01 formal canvas series on Vite 8

The first quiet-host formal series that completed the full sample set (the 2026-12-30 attempts never reached the stress samples). Two series ran to the DOM bench plus stress (A, C); an intermediate rerun (B) aborted at the first GPU sample because restarting the dev server mid-session triggered Vite's dependency re-optimization and a page reload during warmup — an environment clash, not a code regression. Host load stayed at 2.2–4.3/10 (ratio < 0.7×cores, `contended: false`). Thresholds were not changed.

- Series A: warmup 4,288 ms; VRT 4,312 / 5,076 / 4,660 / 5,688 / 5,830 ms (median 5,076); DOM 300 47.4 / 48.9 / 49.3 fps (median 48.9); stress1000 59.9 ×3; stress3000 56.1–56.4. The functional section then stopped at DOM VRT because the dev server had rewritten the dynamic `@zumer/snapdom` import to a stale optimize hash after a re-optimization, serving 504 (`kpi-vite8.log`).
- Series C (fresh dep cache, warmed pages): VRT 4,979 / 5,070 / 4,723 / 4,804 / 4,268 ms (median 4,804); DOM 300 50.5 / 50.2 / 50.3 fps (median 50.3); stress1000 59.9 ×3; stress3000 55.6 / 55.4 / 55.3; DOM VRT 20 captured in 1,437 ms; filmstrip 11 frames with heap 142 → 158 → 111 MB; baseline HTTP roundtrip 200/list/200/200; HMR same-boot true; idle CPU sample 38.7%; zero console errors and bad responses. `mixed 1000` on the long-lived tab timed out after 90 s with the renderer unresponsive — the previously documented open reliability issue, after which the remaining gates ran and passed on the recovered page.

Verdict against the unchanged targets: **VRT 100 passes** (medians 4,804 / 5,076 ms < 10,000 ms, consistent with the Vite 7 era 4,748 / 5,127 ms), **DOM 300 fails** (medians 50.3 / 48.9 fps < 60 fps, at the same level as Vite 7's 49.4 / 48.4). Two additional real failures were surfaced by this first full completion: `stressRecorded` fails because the stress layout yields 656/2,656 instances against the gate's 1,000/3,000 — the shortfall is exactly the 344-story catalog, i.e. the stress node budget is computed after the catalog filter and the gate expectation does not match that semantics (open, needs a product decision); and the series status is `fail` overall. Vite 8 itself shows no canvas or DOM performance regression. Logs, `kpi-verify.json` and progress are preserved in `GPUStory-verify/kpi-vite8-20270101/`.

## Reproducible quiet-host protocol

1. Use the same browser version, hardware and source revision. Record viewport, DPR, CPU, available cores and initial load.
2. Stop unrelated work you control. Do not kill user-owned processes or clear their browser state. Leave the server on 5174 and port 5173 untouched.
3. Run browser suites serially. Do not overlap benchmarks with builds, renders or other tests.
4. Use the standard 1600×900 / DPR 1 harness viewport. Formal VRT sampling uses one warmup plus five samples; `--quick` uses three and is for development only. Each VRT sample runs in a fresh tab and calls `__scCanvas.destroy()` before closing it, because tab close/navigation does not run React unmount and GPU resources otherwise accumulate until the renderer wedges.
5. Record all samples, glisse instance counts, timings, host load and functional gates. Keep mixed/canvas results separate from stress-only results.
6. Initial load above 70% of available cores makes performance inconclusive. Keep per-sample and final load as evidence; do not cherry-pick low-load samples.
7. Preserve JSON, logs and screenshots outside the repository. Inspect screenshots to confirm the measured workload actually rendered. Report failures and inconclusive runs without calling them passes.

Use `npm run verify:kpi -- --series=canvas` for mixed/canvas and functional checks, `--series=stress` for stress-only samples, or `--series=both` (default). Every VRT, DOM and stress sample records total and glisse instance counts. Stress-only output uses `measured`, not a product performance `pass`; it cannot satisfy the release targets.

The harness also measures stress 1000/3000, DOM VRT, filmstrip, idle CPU, baseline persistence and HMR. Passing a stress-only workload does not establish the mixed catalog's product target. A fresh quiet-host release rerun is still required.
