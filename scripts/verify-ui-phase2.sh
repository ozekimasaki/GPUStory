#!/bin/zsh
# Phase 2 UI golden paths (ego-browser). Run after App wiring is in place.
export PATH="/Users/hypersthene/.local/share/mise/installs/node/latest/bin:$PATH"
ego-browser nodejs <<'EOF'
const task = await taskSpace("StoryCanvas phase2 UI verification");
const page = task.page("p1");
const V = "/Users/hypersthene/lab/GPUStory-verify/";
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });

const nodePoint = async (key) =>
  page.evaluate((k) => {
    const c = window.__scCanvas;
    const inst = window.__scLayout.instances.find((i) => i.key === k);
    const r = inst.rect;
    const p = c.worldToScreen({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
    const sr = c.surface.getBoundingClientRect();
    return { x: p.x + sr.left, y: p.y + sr.top };
  }, key);

// V1/V2 inspector
await page.goto("http://localhost:5174/?mode=gpu&force=1", { timeout: 60000 });
await page.waitForFunction(() => typeof window.__scMountMs === "number", undefined, { timeout: 60000 });
await page.click('loc=role:button[name="Inspect"]');
await page.evaluate(() => {
  const c = window.__scCanvas;
  const n = window.__scLayout.instances.find((i) => i.key === "glisse/switch/on/light/375/ja");
  const vw = c.surface.clientWidth, vh = c.surface.clientHeight;
  c.setCamera({ x: n.rect.x + n.rect.width / 2 - vw / 2, y: n.rect.y + n.rect.height / 2 - vh / 2, zoom: 1 });
});
await page.waitForTimeout(800);
let p = await nodePoint("glisse/switch/on/light/375/ja");
await page.keyboard.down("Shift");
await page.mouse.click(p.x, p.y, { label: "shift-click switch node" });
await page.keyboard.up("Shift");
await page.waitForTimeout(600);
const v1 = await page.evaluate(() => window.__scInspector);
const shot1 = await page.screenshot({ path: V + "phase2-inspector.png" });
await page.mouse.click(p.x, p.y, { label: "drill click 1/2" });
await page.waitForTimeout(120);
await page.mouse.click(p.x, p.y, { label: "drill click 2/2" });
await page.waitForTimeout(600);
const v2drill = await page.evaluate(() => window.__scInspector);
await page.keyboard.press("Escape");
await page.waitForTimeout(400);
const v2esc = await page.evaluate(() => window.__scInspector);
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
const v2esc2 = await page.evaluate(() => window.__scInspector);
console.log(JSON.stringify({ v1, v2drill, v2esc, v2esc2, shot1 }));

// V4 filmstrip
await page.click('loc=role:button[name="Film"]');
await page.keyboard.down("Shift");
await page.mouse.click(p.x, p.y, { label: "select switch for film" });
await page.keyboard.up("Shift");
await page.waitForTimeout(400);
await page.click('loc=role:button[name="録画"]');
await page.waitForTimeout(600);
await page.mouse.click(p.x, p.y, { label: "toggle switch during recording" });
await page.waitForTimeout(1200);
await page.mouse.click(p.x, p.y, { label: "toggle switch back" });
await page.waitForTimeout(1200);
const v4frames = await page.evaluate(() => window.__scFilmstrip.frames());
await page.click('loc=role:button[name="停止"]');
await page.waitForTimeout(400);
const v4after = await page.evaluate(() => window.__scFilmstrip.frames());
const shot4 = await page.screenshot({ path: V + "phase2-filmstrip.png" });
console.log(JSON.stringify({ v4frames, v4after, shot4 }));

// V5 baseline roundtrip via UI
await page.click('loc=role:button[name="VRT"]');
await page.waitForTimeout(18000);
await page.fill('input[aria-label="ベースラインラベル"]', "uitest");
await page.waitForFunction(() => {
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.includes("表示中を保存"));
  return b && !b.disabled;
}, undefined, { timeout: 120000 });
await page.click('loc=role:button[name="表示中を保存"]');
await page.waitForFunction(() => {
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === "比較");
  return b && !b.disabled;
}, undefined, { timeout: 180000 });
await page.waitForTimeout(1000);
const list1 = await page.evaluate(() => fetch("/__storycanvas/baselines/").then((r) => r.json()));
await page.click('loc=role:button[name="比較"]');
await page.waitForTimeout(6000);
const cmp = await page.evaluate(() => window.storycanvasBaseline ?? null);
const shot5 = await page.screenshot({ path: V + "phase2-baseline-diff.png" });
console.log(JSON.stringify({ saved: list1.baselines.filter((b) => b.label === "uitest").length, cmp: cmp && { count: cmp.count, changed: cmp.changedCount }, shot5 }));

// V6 refraction-off continuity + V3 overview select (adopted config: lod opt-in)
await page.goto("http://localhost:5174/?mode=gpu", { timeout: 60000 });
await page.waitForFunction(() => typeof window.__scMountMs === "number", undefined, { timeout: 60000 });
await page.waitForTimeout(4000);
const refractOverview = await page.evaluate(() => document.querySelectorAll('[data-glisse-refraction="off"]').length);
const lodOverview = await page.evaluate(() => window.__scLod);
const shot6a = await page.screenshot({ path: V + "phase2-lod-overview.png" });
p = await nodePoint("glisse/glass/regular/light/768/ja");
await page.keyboard.down("Shift");
await page.mouse.click(p.x, p.y, { label: "shift-click node at overview" });
await page.keyboard.up("Shift");
await page.waitForTimeout(800);
const v3 = await page.evaluate(() => ({ lod: window.__scLod, inspector: window.__scInspector }));
await page.evaluate(() => {
  const c = window.__scCanvas;
  const n = window.__scLayout.instances.find((i) => i.key === "glisse/glass/regular/light/768/ja");
  const vw = c.surface.clientWidth, vh = c.surface.clientHeight;
  c.setCamera({ x: n.rect.x + n.rect.width / 2 - vw / 2, y: n.rect.y + n.rect.height / 2 - vh / 2, zoom: 1 });
});
await page.waitForTimeout(1200);
const refractCloseup = await page.evaluate(() => document.querySelectorAll('[data-glisse-refraction="off"]').length);
const shot6b = await page.screenshot({ path: V + "phase2-lod-closeup.png" });
// V7 LOD opt-in experimental probe
await page.goto("http://localhost:5174/?mode=gpu&lod=1", { timeout: 60000 });
await page.waitForFunction(() => typeof window.__scMountMs === "number", undefined, { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(6000);
const v7 = await page.evaluate(() => ({ lod: window.__scLod, debug: window.__scLodDebug, errors: (window.__scLodErrors ?? []).slice(0, 3) }));
console.log(JSON.stringify({ refractOverview, lodOverview, v3, refractCloseup, v7, shot6a, shot6b }));
await task.finish({ keep: [] });
console.log("UI_VERIFY_DONE");
EOF