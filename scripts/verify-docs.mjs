// Phase 6: Docs（autodocs / DocsPage / MDX / blocks / react-docgen）を検証する。
import fs from 'node:fs/promises';
import {
  BASE,
  OUT,
  openSpace,
  finish,
  gotoReady,
  installDiagnostics,
  createDiagnostics,
  collectDiagnostics,
} from './lib/ego-driver.mjs';
import { waitFor } from './lib/e2e-kit.mjs';

const DIR = `${OUT}phase6/`;

function withParams(params) {
  const url = new URL(BASE);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.href;
}

function snapshot(page) {
  return page.evaluate(() => {
    const q = (selector) => document.querySelector(selector);
    const qa = (selector) => [...document.querySelectorAll(selector)];
    const pageEl = q('[data-testid="docs-page"]');
    const docsIndex = window.__scDocsIndex ?? [];
    return {
      present: !!pageEl,
      id: pageEl?.getAttribute('data-docs-id') ?? null,
      kind: pageEl?.getAttribute('data-docs-kind') ?? null,
      docs: window.__scDocs ?? null,
      docsIndex,
      meta: q('[data-testid="docs-meta"]')?.textContent?.trim() ?? null,
      headings: qa('[data-testid="docs-page"] h2').map((el) => el.textContent?.trim() ?? ''),
      canvases: qa('[data-testid="docs-canvas"]').map((el) => ({
        key: el.getAttribute('data-story-key'),
        text: el.textContent?.trim() ?? '',
      })),
      sources: qa('[data-testid="docs-source"]').map((el) => ({
        of: el.getAttribute('data-source-of'),
        text: el.textContent ?? '',
      })),
      controls: !!q('[data-testid="docs-controls"]'),
      props: qa('[data-testid="docs-prop"]').map((el) => el.getAttribute('data-prop')),
      palette: !!q('[data-testid="docs-color-palette"]'),
      icons: !!q('[data-testid="docs-icon-gallery"]'),
      sidebarDocs: qa('[data-entry-id$="--docs"]').map((el) => el.getAttribute('data-entry-id')),
      urlPath: new URL(location.href).searchParams.get('path'),
      focusPath: window.__scNav?.entry?.id ?? null,
    };
  });
}

export async function run(ego) {
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego, 'storycanvas docs verify');
  const diagnostics = createDiagnostics();
  const failures = [];
  const result = { ok: false, failures, errors: [], badResponses: [] };
  const need = (condition, message) => {
    if (!condition) failures.push(message);
  };
  try {
    await installDiagnostics(page);
    const ready = async (url) => {
      await gotoReady(page, url, { settle: 1200 });
    };
    // docs ルートは CanvasStage を持たないため、__scCanvas ではなく docs の準備完了を待つ。
    const readyDocs = async (url) => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForFunction('window.__scDocs && window.__scDocs.status === "ready"', undefined, { timeout: 60000 });
    };

    // 1. Storybook の index を読み、docs エントリを特定する。
    await ready(withParams({ mode: 'gpu', tags: 'csf', force: '1' }));
    const base = await snapshot(page);
    const autodocs = base.docsIndex.find((entry) => entry.docsKind === 'autodocs' && entry.storyId === 'csf/csf-status-badge');
    const mdx = base.docsIndex.find((entry) => entry.docsKind === 'mdx' && entry.title === 'Badge Docs');
    need(!!autodocs, `autodocs entry missing: ${JSON.stringify(base.docsIndex.map((e) => e.id))}`);
    need(!!mdx, 'mdx entry missing');
    need(new Set(base.docsIndex.map((entry) => entry.id)).size === base.docsIndex.length, 'docs index ids must be unique');
    need(base.sidebarDocs.length >= 2, `sidebar docs entries: ${base.sidebarDocs.join(',')}`);

    // 2. autodocs: DocsPage の主要ブロックと canvas / controls / docgen。
    await readyDocs(withParams({ mode: 'gpu', path: `/docs/${autodocs.id}` }));
    const auto = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.present && snap.kind === 'autodocs' && snap.docs?.status === 'ready' && snap.canvases.length > 0 ? snap : null;
      },
      { label: 'autodocs ready', timeout: 30000 },
    );
    need(auto.meta?.includes('CSF/Status Badge'), `autodocs title: ${auto.meta}`);
    need(auto.canvases.some((c) => (c.key ?? '').startsWith('csf/csf-status-badge/')), `autodocs canvas story: ${auto.canvases.map((c) => c.key).join(',')}`);
    need(auto.controls, 'autodocs Controls block missing');
    need(auto.sources.length > 0 && auto.sources[0].text.includes('export const Default'), 'autodocs Source block missing story source');
    need(auto.urlPath === `/docs/${autodocs.id}`, `autodocs URL path: ${auto.urlPath}`);
    need(Array.isArray(auto.docs?.docgen?.names) && auto.docs.docgen.names.length > 0, 'react-docgen registry empty');
    need(auto.docs.docgen.names.includes('Badge'), `react-docgen does not know Badge: ${auto.docs?.docgen?.names?.slice(0, 10).join(',')}`);
    await page.screenshot({ path: `${DIR}autodocs.png` });
    result.autodocs = { id: autodocs.id, canvases: auto.canvases.length, props: auto.props, docgenTarget: auto.docs.docgen.target };

    // 3. MDX: blocks が DOM に出て、Source が CSF の定義と一致する。
    await readyDocs(withParams({ mode: 'gpu', path: `/docs/${mdx.id}` }));
    const doc = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.present && snap.kind === 'mdx' && snap.docs?.status === 'ready' && snap.canvases.length > 0 ? snap : null;
      },
      { label: 'mdx ready', timeout: 30000 },
    );
    for (const heading of ['Canvas', 'Source', 'Controls', 'Stories', 'Colors', 'Icons']) {
      need(doc.headings.includes(heading), `MDX heading missing: ${heading} (${doc.headings.join(' / ')})`);
    }
    need(doc.canvases.length >= 2, `MDX canvases (Canvas + Stories): ${doc.canvases.length}`);
    need(doc.sources.some((s) => s.text.includes('export const Default')), 'MDX Source block should contain Default story source');
    need(doc.controls, 'MDX Controls block missing');
    need(doc.palette, 'MDX ColorPalette block missing');
    need(doc.icons, 'MDX IconGallery block missing');
    need(doc.urlPath === `/docs/${mdx.id}`, `MDX URL path: ${doc.urlPath}`);
    need(doc.meta?.includes('CSF/Status Badge'), `MDX Meta of resolution: ${doc.meta}`);
    await page.screenshot({ path: `${DIR}mdx.png` });
    result.mdx = { id: mdx.id, headings: doc.headings, canvases: doc.canvases.map((c) => c.key), sources: doc.sources.map((s) => s.of) };

    // 4. サイドバーから story に戻れる。
    const clicked = await page.evaluate(() => {
      const el = document.querySelector('[data-entry-id="csf-glass-button--glass"]');
      if (!el) return false;
      el.click();
      return true;
    });
    need(clicked, 'sidebar story entry should exist');
    const back = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return !snap.present && snap.urlPath === '/story/csf-glass-button--glass' ? snap : null;
      },
      { label: 'sidebar navigation back to story', timeout: 15000 },
    );
    need(back.focusPath === 'csf-glass-button--glass', `focus entry after navigating back: ${back.focusPath}`);

    // 5. MDX の deep link を再読み込みしても同じ docs に入る。
    await readyDocs(withParams({ mode: 'gpu', path: `/docs/${mdx.id}` }));
    const reloaded = await waitFor(
      async () => {
        const snap = await snapshot(page);
        return snap.present && snap.docs?.status === 'ready' && snap.canvases.length > 0 ? snap : null;
      },
      { label: 'mdx deep link reload', timeout: 30000 },
    );
    need(reloaded.id === mdx.id, `deep link id: ${reloaded.id}`);
    need(reloaded.docs?.target === 'csf/csf-status-badge', `deep link target: ${reloaded.docs?.target}`);

    const final = await collectDiagnostics(page, diagnostics);
    result.errors = final.errors;
    result.badResponses = final.badResponses;
    need(final.errors.length === 0, `console errors: ${final.errors.join(' | ')}`);
    need(final.badResponses.length === 0, `HTTP errors: ${final.badResponses.join(' | ')}`);
    result.ok = failures.length === 0 && final.errors.length === 0 && final.badResponses.length === 0;
    await fs.writeFile(`${DIR}docs-verify.json`, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({ ok: result.ok, failures, errors: final.errors, badResponses: final.badResponses }, null, 2));
    return result;
  } finally {
    await finish(task);
  }
}
