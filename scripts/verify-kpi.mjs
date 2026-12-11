// KPI / 回帰の総合検証（ego lite）。旧 verify-kpi / verify-kpi2 / verify-kpi3 /
// verify-phase2 / verify-vrt-parallel の検証項目を 1 本にまとめたもの。
// VRT 100 x3 / DOM 300 x3 / stress 1000・3000 / HMR / mixed 1000 / idle /
// idle CPU / filmstrip / baseline HTTP を計測する。
import fs from 'node:fs/promises';
import { appendFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  BASE,
  OUT,
  openSpace,
  finish,
  gotoReady,
  sleep,
  median,
  idleCpu,
  cellElementPoint,
  hostInfo,
  hostLoad,
} from './lib/ego-driver.mjs';

const DIR = OUT;

export async function run(ego, args = []) {
  // 正式判定は warmup 1 + 5 標本。開発用に --quick（warmup 1 + 3 標本）を許す。
  const quick = Array.isArray(args) && args.includes('--quick');
  const VRT_SAMPLES = quick ? 3 : 5;
  const PROG = `${OUT}kpi-progress.log`;
  const log = (...args) => {
    const s = args.join(' ');
    appendFileSync(PROG, `${new Date().toISOString().slice(11, 19)} ${s}\n`);
    process.stdout.write(`${s}\n`);
  };
  writeFileSync(PROG, '');
  log('kpi start');
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego);
  const results = {
    at: new Date().toISOString(),
    env: null,
    viewport: null,
    host: hostInfo(),
    vrtWarmup: null,
    vrt: [],
    dom: [],
    stress1000: [],
    stress3000: [],
  };
  const storyPath = fileURLToPath(new URL('../src/stories/glisse/button.story.tsx', import.meta.url));
  let storyOriginal = null;
  try {
    results.viewport = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio }));
    results.env = await page.evaluate(() => navigator.userAgent);

    // VRT 100（warmup 1 + 計測 N）。全標本に負荷を残す。
    const runVrtSample = async (label) => {
      const host = hostLoad();
      await gotoReady(page, `${BASE}?mode=gpu&vrt=100&force=1`, { settle: 3000 });
      await page.waitForFunction('window.storycanvasVrt', undefined, { timeout: 120000 });
      const r = await page.evaluate(() => window.storycanvasVrt);
      const sample = {
        totalMs: r.totalMs,
        baselineMs: r.baselineMs,
        settleMs: r.settleMs,
        afterMs: r.afterMs,
        diffMs: r.diffMs,
        changed: r.changedCount,
        samples: r.samples?.length,
        host,
        environment: host.contended ? 'contended' : 'quiet',
      };
      log('vrt', label, r.totalMs, `load ${host.load1}/${host.cores}`, sample.environment);
      await sleep(4000);
      return sample;
    };

    results.vrtWarmup = await runVrtSample('warmup');
    for (let i = 0; i < VRT_SAMPLES; i++) results.vrt.push(await runVrtSample(String(i + 1)));
    await page.screenshot({ path: `${DIR}kpi-vrt-panel.png` });

    // DOM 300（3 回）
    for (let i = 0; i < 3; i++) {
      await gotoReady(page, `${BASE}?mode=dom&n=300&bench=1`, { settle: 3000 });
      await page.waitForFunction('window.storycanvasBench', undefined, { timeout: 180000 });
      const r = await page.evaluate(() => window.storycanvasBench);
      results.dom.push({ avgFps: r.avgFps, p95Ms: r.p95Ms, jank: r.jankPercent, mountMs: r.mountMs });
      log('dom', i + 1, r.avgFps, r.p95Ms);
      await sleep(4000);
    }

    // stress 1000 / 3000
    for (const n of [1000, 3000]) {
      const rows = n === 1000 ? results.stress1000 : results.stress3000;
      for (let i = 0; i < 3; i++) {
        await gotoReady(page, `${BASE}?mode=gpu&n=${n}&tags=stress&bench=1`, { settle: 3000 });
        await page.waitForFunction('window.storycanvasBench', undefined, { timeout: 180000 });
        const r = await page.evaluate(() => window.storycanvasBench);
        rows.push({ avgFps: r.avgFps, p95Ms: r.p95Ms, jank: r.jankPercent, mountMs: r.mountMs, settleMs: r.settleMs, nodes: r.nodes });
        log(`stress${n}`, i + 1, r.avgFps, r.p95Ms, r.jankPercent, r.mountMs, r.settleMs);
        await sleep(3000);
      }
      await page.screenshot({ path: `${DIR}kpi-${n}-stress.png` });
    }

    // DOM VRT 20（旧 verify-kpi の項目）
    await gotoReady(page, `${BASE}?mode=dom&vrt=20`, { settle: 1000 });
    await page.waitForFunction('window.storycanvasVrt', undefined, { timeout: 120000 });
    const vrtDom = await page.evaluate(() => window.storycanvasVrt);
    results.vrtDom20 = { totalMs: vrtDom.totalMs, changedCount: vrtDom.changedCount, mode: vrtDom.mode };
    log('vrtDom20', vrtDom.totalMs, vrtDom.mode);

    // filmstrip（実ポインタ入力で glisse のハンドラを動かす）
    await gotoReady(page, `${BASE}?mode=gpu&force=1`, { settle: 1000 });
    const key = 'glisse/switch/on/light/375/ja';
    await page.evaluate((k) => {
      const c = window.__scCanvas;
      const inst = window.__scLayout.instances.find((i) => i.key === k);
      if (!inst) return;
      const vw = c.surface.clientWidth;
      const vh = c.surface.clientHeight;
      c.setCamera({ x: inst.rect.x + inst.rect.width / 2 - vw / 2, y: inst.rect.y + inst.rect.height / 2 - vh / 2, zoom: 1 });
    }, key);
    await sleep(600);
    const heapBefore = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
    await page.evaluate((k) => window.__scFilmstrip.start(k), key);
    await sleep(1200);
    const pt = await cellElementPoint(page, key, 'button');
    for (let i = 0; i < 6; i++) {
      await page.mouse.click(pt.x, pt.y, { label: 'toggle switch while recording' });
      await sleep(800);
    }
    const frames = await page.evaluate(() => window.__scFilmstrip.frames());
    const heapDuring = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
    await page.evaluate(() => window.__scFilmstrip.stop());
    await sleep(1500);
    const heapAfter = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576));
    results.filmstrip = { frames, heapBefore, heapDuring, heapAfter };
    log('filmstrip', JSON.stringify(results.filmstrip));

    // mixed 1000（glisse 192 + stress）
    results.mixed1000 = { responsive: false };
    try {
      await gotoReady(page, `${BASE}?mode=gpu&n=1000`, { mountTimeout: 90000, settle: 5000 });
      const s1 = await page.evaluate(() => window.__scCanvas.getStats());
      await sleep(3000);
      const s2 = await page.evaluate(() => window.__scCanvas.getStats());
      results.mixed1000 = { responsive: true, nodes: s2.nodes, pending: s2.pending, framesDelta: s2.frames - s1.frames, lod: await page.evaluate(() => window.__scLod) };
    } catch (e) {
      results.mixed1000 = { responsive: false, error: String(e).slice(0, 160) };
    }
    log('mixed1000', JSON.stringify(results.mixed1000));

    // idle（既定データセット 264 インスタンス）+ idle CPU 10s
    await gotoReady(page, `${BASE}?mode=gpu`, { settle: 4000 });
    results.idle = await page.evaluate(() => ({
      stats: window.__scCanvas.getStats(),
      heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
    }));
    results.idleCpu = { ...(await idleCpu(page, 10000)), lod: await page.evaluate(() => window.__scLod) };
    await page.screenshot({ path: `${DIR}phase2-idle-overview.png` });
    log('idle', JSON.stringify(results.idle.stats), 'cpu', results.idleCpu.pct);

    // baseline HTTP roundtrip（サーバー永続化）
    const meta = {
      id: 'verify-roundtrip__t1',
      key: 'glisse/button/glass/light/375',
      storyId: 'glisse/button',
      variantId: 'glass',
      label: 't1',
      theme: 'light',
      width: 375,
      mutation: 0,
      scale: 1,
      pxWidth: 4,
      pxHeight: 4,
      createdAt: new Date().toISOString(),
    };
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FAP5FDvcfRYWgAAAAAElFTkSuQmCC';
    const post = await fetch(`${BASE}__storycanvas/baselines/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ meta, pngBase64 }),
    });
    const list = await (await fetch(`${BASE}__storycanvas/baselines/`)).json();
    const get = await fetch(`${BASE}__storycanvas/baselines/verify-roundtrip__t1`);
    const del = await fetch(`${BASE}__storycanvas/baselines/verify-roundtrip__t1`, { method: 'DELETE' });
    const list2 = await (await fetch(`${BASE}__storycanvas/baselines/`)).json();
    results.baselineHttp = {
      post: post.status,
      listed: list.baselines.some((b) => b.id === meta.id),
      get: get.status,
      getType: get.headers.get('content-type'),
      del: del.status,
      removed: !list2.baselines.some((b) => b.id === meta.id),
    };
    log('baselineHttp', JSON.stringify(results.baselineHttp));

    // HMR（最後に行う。失敗しても元ファイルへ戻す）
    await gotoReady(page, `${BASE}?mode=gpu`, { settle: 2500 });
    const bootBefore = await page.evaluate(() => window.__scBootId);
    storyOriginal = await fs.readFile(storyPath, 'utf8');
    results.hmr = { sameBoot: false, hmrMs: null };
    try {
      const t0 = Date.now();
      await fs.writeFile(storyPath, storyOriginal.replace("label: 'Glass'", "label: 'GlassHmr'"));
      await page.waitForFunction(
        () => [...document.querySelectorAll('.sc-frame-label')].some((e) => e.textContent === 'Button · GlassHmr · light · 375 · ja'),
        undefined,
        { timeout: 30000 },
      );
      results.hmr.hmrMs = Date.now() - t0;
      const hmr = await page.evaluate(() => ({ bootId: window.__scBootId, log: window.__scHmrLog, nodes: window.__scCanvas.getStats().nodes }));
      results.hmr.sameBoot = bootBefore === hmr.bootId;
      results.hmr.nodes = hmr.nodes;
      results.hmr.log = hmr.log?.slice(-8);
    } finally {
      await fs.writeFile(storyPath, storyOriginal);
      await page
        .waitForFunction(
          () => [...document.querySelectorAll('.sc-frame-label')].some((e) => e.textContent === 'Button · Glass · light · 375 · ja'),
          undefined,
          { timeout: 30000 },
        )
        .catch(() => {});
      storyOriginal = null;
    }
    log('hmr', results.hmr.sameBoot, results.hmr.hmrMs, results.hmr.nodes);

    results.medians = {
      vrtTotalMs: median(results.vrt.map((r) => r.totalMs)),
      domAvgFps: median(results.dom.map((r) => r.avgFps)),
    };
    results.hostEnd = hostLoad();
    const contendedSamples = results.vrt.filter((r) => r.environment === 'contended').length;
    // 判定は実行前のホスト状態で行う。VRT 自身が負荷を上げるため、計測中の load を
    // 判定に使うと自分の負荷で inconclusive になってしまう。標本側は証拠として残す。
    const contended = results.host.contended;
    results.environment = {
      initial: contended ? 'contended' : 'quiet',
      during: contendedSamples,
      verdict: contended ? 'contended' : 'quiet',
      thresholdRatio: 0.7,
    };
    // 性能ゲートは環境条件付き、機能ゲートは常に判定する。
    const perfGates = {
      vrt10s: results.medians.vrtTotalMs < 10000,
      dom60fps: results.medians.domAvgFps >= 60,
    };
    const functionalGates = {
      filmstripFrames: frames >= 2,
      filmstripHeapDelta: heapDuring - heapBefore < 20,
      baselineRoundtrip:
        results.baselineHttp.post === 200 &&
        results.baselineHttp.listed &&
        results.baselineHttp.get === 200 &&
        results.baselineHttp.del === 200 &&
        results.baselineHttp.removed,
      hmrSameBoot: results.hmr.sameBoot,
    };
    results.gates = { ...perfGates, ...functionalGates };
    const functionalOk = Object.values(functionalGates).every(Boolean);
    const perfOk = Object.values(perfGates).every(Boolean);
    // 負荷時は性能の合否を断定しない（合格にも失敗にもしない）。機能の失敗は常に fail。
    results.status = !functionalOk ? 'fail' : contended ? 'inconclusive' : perfOk ? 'pass' : 'fail';
    results.note =
      results.status === 'inconclusive'
        ? `ホスト負荷が高い（load ${results.host.load1}/${results.host.cores}、contended 標本 ${contendedSamples}/${results.vrt.length}）。性能ゲートは判定不能。静かな環境で再実行する。`
        : results.status === 'fail'
          ? '閾値未達または機能ゲート失敗。kpi-verify.json の標本を確認する。'
          : '';
    log('GATES', JSON.stringify(results.gates));
    log('STATUS', results.status, results.note);
    await fs.writeFile(`${DIR}kpi-verify.json`, JSON.stringify(results, null, 2));
    return { ok: results.status === 'pass', status: results.status };
  } finally {
    if (storyOriginal !== null) {
      await fs.writeFile(storyPath, storyOriginal).catch(() => {});
    }
    await finish(task);
  }
}
