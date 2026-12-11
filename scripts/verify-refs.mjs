// Phase 9: dev の `/index.json`（SSR）と composition / refs / getStoryHrefs（ego lite）。
import fs from 'node:fs/promises';
import { BASE, OUT, openSpace, finish, gotoReady, installDiagnostics, createDiagnostics, collectDiagnostics } from './lib/ego-driver.mjs';

const DIR = `${OUT}phase9/`;

export async function run(ego) {
  await fs.mkdir(DIR, { recursive: true });
  const { task, page } = await openSpace(ego);
  const failures = [];
  try {
    await installDiagnostics(page);
    const diag = createDiagnostics();
    const url = `${BASE}?mode=dom&nav=1&refs=${encodeURIComponent(BASE)}&force=1`;
    await gotoReady(page, url, { settle: 2500 });
    await collectDiagnostics(page, diag);

    const data = await page.evaluate(async () => {
      const response = await fetch('/index.json', { cache: 'no-store' });
      const index = await response.json();
      const entries = Object.values(index.entries ?? {});
      const refLinks = [...document.querySelectorAll('[data-testid="sidebar-ref-entry"]')].map((el) => ({
        id: el.getAttribute('data-entry-id'),
        href: el.getAttribute('href'),
        target: el.getAttribute('target'),
      }));
      return {
        indexStatus: response.status,
        indexV: index.v,
        indexStories: entries.filter((entry) => entry.type === 'story').length,
        indexDocs: entries.filter((entry) => entry.type === 'docs').length,
        refEntries: window.__scRefs?.length ?? -1,
        refErrors: window.__scRefErrors ?? [],
        refLinks,
        mainConfig: window.__scMainConfig ?? null,
        hrefs: window.__scGetStoryHrefs?.({ id: 'csf-status-badge--default', args: 'count:3' }) ?? null,
      };
    });
    await page.screenshot({ path: `${DIR}refs.png` });

    const need = (cond, msg) => {
      if (!cond) failures.push(msg);
    };
    need(data.indexStatus === 200, `dev index.json status: ${data.indexStatus}`);
    need(data.indexV === 5, `dev index v: ${data.indexV}`);
    // index は story export（variant）ごとに 1 entry。件数は固定せず、
    // 自身の index（stories + docs）を ref として平坦化した数と一致することを見る。
    need(data.indexStories > 0, `dev index stories: ${data.indexStories}`);
    need(data.indexDocs >= 1, `dev index docs: ${data.indexDocs}`);
    need(
      data.refEntries === data.indexStories + data.indexDocs,
      `ref entries: ${data.refEntries} (stories ${data.indexStories} + docs ${data.indexDocs})`,
    );
    need(data.refErrors.length === 0, `ref errors: ${data.refErrors.join(' | ')}`);
    need(data.refLinks.length === data.refEntries, `sidebar ref links: ${data.refLinks.length} / refs ${data.refEntries}`);
    need(
      data.refLinks.every((link) => link.target === '_blank' && String(link.href).includes('?path=/')),
      'sidebar ref links lack target=_blank or path',
    );
    need(data.mainConfig?.base === '/', `main config base: ${data.mainConfig?.base}`);
    need(
      String(data.hrefs?.storyHref ?? '').startsWith(`${BASE}?path=/story/csf-status-badge--default&args=count:3`),
      `getStoryHrefs storyHref: ${data.hrefs?.storyHref}`,
    );
    need(String(data.hrefs?.docsHref ?? '').includes('?path=/docs/csf-status-badge--docs'), `getStoryHrefs docsHref: ${data.hrefs?.docsHref}`);
    need(diag.errors.length === 0, `console/page errors: ${diag.errors.join(' | ')}`);
    need(diag.badResponses.length === 0, `bad responses: ${diag.badResponses.join(' | ')}`);

    await fs.writeFile(
      `${DIR}refs-verify.json`,
      JSON.stringify({ at: new Date().toISOString(), url, data, errors: diag.errors, extensionErrors: diag.extensionErrors, badResponses: diag.badResponses, failures, ok: failures.length === 0 }, null, 2),
    );
    console.log(JSON.stringify({ ok: failures.length === 0, indexStories: data.indexStories, refEntries: data.refEntries, failures }, null, 2));
    return { ok: failures.length === 0 };
  } finally {
    await finish(task);
  }
}