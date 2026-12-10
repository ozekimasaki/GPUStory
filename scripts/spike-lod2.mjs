// LOD 合成プレースホルダの idle CPU 検証（ego lite / CDP Performance.getMetrics）。
// ?lod=1 の overview で capturing が drain され、placeholder が有効、CPU が 40% 以下か。
import fs from 'node:fs/promises';
import { BASE, OUT, openSpace, finish, gotoReady, sleep, idleCpu, median } from './lib/ego-driver.mjs';

const PHASE3 = `${OUT}phase3/`;

export async function run(ego) {
  await fs.mkdir(PHASE3, { recursive: true });
  const { task, page } = await openSpace(ego);
  try {
    const out = { at: new Date().toISOString(), kind: 'synthetic', viewport: null, idle: [], lod: null, notes: [] };
    const ready = async (url) => {
      await gotoReady(page, url, { settle: 2000 });
      out.viewport ??= await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio }));
    };

    // snapshot モードは既知の capture ストーム（README/spike-phase2.json）のため、
    // 既定の合成プレースホルダを計測対象にする。
    for (let i = 0; i < 3; i++) {
      await ready(`${BASE}?mode=gpu&lod=1`);
      await page.evaluate(() => {
        const w = window;
        w.__scLod = w.__scLod ?? {};
      });
      const l0 = await page.evaluate(() => ({ lod: window.__scLod, debug: window.__scLodDebug, nodes: window.__scLayout.instances.length }));
      await page.screenshot({ path: `${PHASE3}w2-synthetic-overview-${i + 1}.png` });
      const cpu = await idleCpu(page, 10000);
      const l1 = await page.evaluate(() => ({ lod: window.__scLod, debug: window.__scLodDebug, errors: window.__scLodErrors ?? [] }));
      out.idle.push({ run: i + 1, ...cpu, lod: l1.lod, debug: l1.debug });
      out.lod = { nodes: l0.nodes, ...l1.lod, debug: l1.debug };
      console.log('run', i + 1, 'cpu%', cpu.pct, 'lod', JSON.stringify(l1.lod), 'debug', JSON.stringify(l1.debug));
      await sleep(1500);
    }

    // all-live 基準の overview スクリーンショット（synthetic との目視比較用）
    await ready(`${BASE}?mode=gpu&lod=0`);
    await page.screenshot({ path: `${PHASE3}w2-alllive-overview.png` });

    out.idleMedianPct = median(out.idle.map((r) => r.pct));
    out.verdict = {
      capturingDrained: (out.lod?.capturing ?? -1) === 0,
      placeholderActive: (out.lod?.placeholder ?? 0) > 0,
      cpuUnder40: out.idleMedianPct <= 40,
    };
    await fs.writeFile(`${PHASE3}spike-lod2.json`, JSON.stringify(out, null, 2));
    console.log('MEDIAN', out.idleMedianPct, 'VERDICT', JSON.stringify(out.verdict));
    return { ok: Object.values(out.verdict).every(Boolean) };
  } finally {
    await finish(task);
  }
}
