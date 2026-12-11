// ego lite 用の共通ドライバ。ブラウザは ego lite の TaskSpace だけを使い、
// Chrome / puppeteer は起動しない。各 verify スクリプトは run(ego) を export し、
// scripts/run-ego.mjs から `ego-browser nodejs` 経由で実行する。
import fs from 'node:fs/promises';
import os from 'node:os';

export const BASE = 'http://localhost:5174/';
export const OUT = '/Users/hypersthene/lab/GPUStory-verify/';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/**
 * ホスト負荷のスナップショット。性能ゲートの判定不能判定に使う。
 * contended は load average (1 分) がコア数の 70% を超えた状態。
 */
export function hostLoad() {
  const [load1, load5, load15] = os.loadavg();
  const cores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  const round = (n) => Math.round(n * 100) / 100;
  return {
    load1: round(load1),
    load5: round(load5),
    load15: round(load15),
    cores,
    ratio: round(load1 / cores),
    contended: load1 > cores * 0.7,
  };
}

/** KPI の環境記録。マシン差と負荷を JSON に残す。 */
export function hostInfo() {
  return {
    platform: process.platform,
    arch: process.arch,
    release: os.release(),
    cpu: os.cpus()[0]?.model ?? 'unknown',
    cores: typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length,
    memGB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
    uptimeMin: Math.round(os.uptime() / 60),
    ...hostLoad(),
  };
}

export async function openSpace(ego, name = 'storycanvas verify') {
  const spaces = await ego.listTaskSpaces();
  const entry = spaces.find((s) => s.name === name);
  let task = null;
  if (!entry) task = await ego.taskSpace(name);
  // 中断した実行の残骸 (agent 所有だが id がもう存在しない) は復旧できないため作り直す。
  else if (entry.ownership === 'agent') task = await ego.taskSpace(entry.id).catch(() => null);
  // ユーザー所有の同名スペースは奪わず、別名で作る。
  if (!task) task = await ego.taskSpace(`${name} ${new Date().toISOString().slice(11, 19)}`);
  const pages = await task.pages();
  const page = pages[0] ?? (await task.adopt((await task.tabs())[0].page));
  // 背景タブ扱いだと dev-server との mark 同期などが遅れるため前面化する。
  await page.cdp('Page.bringToFront').catch(() => {});
  // 旧 Chrome 検証と同じ 1600x900 / DPR1 に揃える（ego 既定は 1512x759 / DPR2）。
  await page
    .cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false })
    .catch(() => {});
  return { task, page };
}

export async function finish(task, keep = []) {
  await task.finish({ keep });
}

/** console error / JS 例外 / HTTP 4xx を CDP イベントから集める準備。 */
export async function installDiagnostics(page) {
  await page.cdp('Runtime.enable');
  await page.cdp('Network.enable');
  // egoAutomated は console イベントを隠すため、検証中だけ切る。
  try {
    await page.cdp('egoAutomated.disable');
  } catch {
    // 既に無効なら無視する。
  }
}

export function createDiagnostics() {
  const diag = { errors: [], badResponses: [], extensionErrors: [] };
  // 複数回 collect しても world の対応を失わないように diag に保持する（JSON には出さない）。
  Object.defineProperty(diag, '_worlds', { value: new Map(), enumerable: false });
  return diag;
}

/**
 * バッファ済みイベントを読み切って diagnostics に足す（読み取りでクリアされる）。
 *
 * ego lite のプロファイルには拡張（1Password / AdGuard / Acrobat）が入っており、
 * その content script の isolated world が遷移のたびに
 * 「A listener indicated an asynchronous response ... message channel closed」
 * を unhandled rejection として投げることがある。これは ego のプロファイル内の
 * 拡張のメッセージングであり、アプリのコードではない。
 * 根拠: Runtime.executionContextId 8 の例外は Runtime.executionContextCreated で
 * auxData.isDefault=false / origin=chrome-extension://… の world に一致する。
 * そのため例外と console は「ページの main world（isDefault=true）」由来だけを
 * 失敗として数え、それ以外は extensionErrors に分けて残す（文言では判定しない）。
 */
export async function collectDiagnostics(page, diag) {
  const events = await page.events();
  const worlds = diag._worlds ?? new Map(); // executionContextId -> isDefault
  for (const e of events) {
    if (e.method === 'Runtime.executionContextCreated') {
      const ctx = e.params.context ?? {};
      worlds.set(ctx.id, ctx.auxData?.isDefault !== false);
    }
  }
  const fromPageWorld = (contextId) => contextId == null || worlds.get(contextId) !== false;
  for (const e of events) {
    if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') {
      const text = (e.params.args ?? [])
        .map((a) => a.value ?? a.description ?? '')
        .filter(Boolean)
        .join(' ');
      if (!text) continue;
      if (fromPageWorld(e.params.executionContextId)) diag.errors.push(text);
      else diag.extensionErrors.push(text);
    } else if (e.method === 'Runtime.exceptionThrown') {
      const d = e.params.exceptionDetails ?? {};
      const text = d.exception?.description ?? d.text ?? 'exception';
      if (fromPageWorld(d.executionContextId)) diag.errors.push(text);
      else diag.extensionErrors.push(text);
    } else if (e.method === 'Network.responseReceived') {
      const status = e.params.response.status;
      if (status >= 400) diag.badResponses.push(`${status} ${e.params.response.url}`);
    }
  }
  return diag;
}

export async function gotoReady(page, url, { settle = 2000, mountTimeout = 120000 } = {}) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction('typeof window.__scMountMs === "number"', undefined, { timeout: mountTimeout });
  await page.waitForFunction('window.__scCanvas && window.__scCanvas.getStats().pending === 0', undefined, {
    timeout: 60000,
  });
  await sleep(settle);
}

export async function metrics(page) {
  // Performance.enable をしないと TaskDuration / ScriptDuration が返らない。
  await page.cdp('Performance.enable');
  const m = await page.cdp('Performance.getMetrics');
  const map = {};
  for (const { name, value } of m.metrics) map[name] = value;
  return map;
}

/** 以前の page.metrics() と同じく TaskDuration の増分から CPU 相当を出す。 */
export async function idleCpu(page, ms = 10000) {
  const t0 = await metrics(page);
  const wall0 = Date.now();
  await sleep(ms);
  const t1 = await metrics(page);
  const wall = (Date.now() - wall0) / 1000;
  return {
    pct: Math.round(((t1.TaskDuration - t0.TaskDuration) / wall) * 1000) / 10,
    wall,
    scriptMs: Math.round((t1.ScriptDuration - t0.ScriptDuration) * 1000),
  };
}

/** インスタンスキーのセル中心をスクリーン座標で返す。 */
export function nodePoint(page, key) {
  return page.evaluate((k) => {
    const c = window.__scCanvas;
    const inst = window.__scLayout.instances.find((i) => i.key === k);
    if (!inst) return null;
    const p = c.worldToScreen({ x: inst.rect.x + inst.rect.width / 2, y: inst.rect.y + inst.rect.height / 2 });
    const sr = c.surface.getBoundingClientRect();
    return { x: p.x + sr.left, y: p.y + sr.top };
  }, key);
}

/** セル内の要素（button など）の中心をスクリーン座標で返す。 */
export function cellElementPoint(page, key, selector = 'button') {
  return page.evaluate(
    ({ k, sel }) => {
      const c = window.__scCanvas;
      const inst = window.__scLayout.instances.find((i) => i.key === k);
      if (!inst) return null;
      const el = c.getNodes().find((e) => {
        const r = c.getNodeRect(e);
        return r && Math.abs(r.x - inst.rect.x) < 1 && Math.abs(r.y - inst.rect.y) < 1;
      });
      const target = el?.querySelector(sel);
      if (!target) return null;
      const r = c.getElementRect(target);
      const p = c.worldToScreen({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
      const sr = c.surface.getBoundingClientRect();
      return { x: p.x + sr.left, y: p.y + sr.top };
    },
    { k: key, sel: selector },
  );
}

export async function writeJson(dir, name, value) {
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(`${dir}${name}`, JSON.stringify(value, null, 2));
}
