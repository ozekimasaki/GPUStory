import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildStoryHrefs,
  fetchRefIndex,
  refHref,
  refsFromConfig,
  refsWithAdhoc,
} from '../../src/stories/refsPure.ts';

test('refsFromConfig fills title/expanded defaults', () => {
  const refs = refsFromConfig({ remote: { url: 'https://example.com/sb' }, other: { url: 'https://x', title: 'X', expanded: false } });
  assert.deepEqual(refs[0], { id: 'remote', title: 'remote', url: 'https://example.com/sb', expanded: true });
  assert.deepEqual(refs[1], { id: 'other', title: 'X', url: 'https://x', expanded: false });
});

test('refsWithAdhoc appends ?refs= urls without duplicating configured refs', () => {
  const base = refsFromConfig({ a: { url: 'http://a/' } });
  const refs = refsWithAdhoc(base, '?refs=http://b/,http://a/');
  assert.deepEqual(
    refs.map((ref) => ref.url),
    ['http://a/', 'http://b/'],
  );
  assert.equal(refs[1].id, 'url');
});

test('fetchRefIndex merges stories/docs from each ref index and records errors', async () => {
  const refs = refsFromConfig({ one: { url: 'http://one/sb' }, two: { url: 'http://two/sb/' } });
  const fetchImpl = async (url) => {
    if (String(url).startsWith('http://one/sb/')) {
      return new Response(
        JSON.stringify({
          v: 5,
          entries: {
            'demo--a': { id: 'demo--a', type: 'story', title: 'Demo', name: 'A' },
            'demo--docs': { id: 'demo--docs', type: 'docs', title: 'Demo', name: 'Docs' },
            bogus: { id: 'bogus', type: 'other' },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response('nope', { status: 404 });
  };
  const { entries, errors } = await fetchRefIndex(refs, fetchImpl);
  assert.deepEqual(
    entries.map((entry) => entry.id),
    ['one/demo--a', 'one/demo--docs'],
  );
  assert.equal(entries[1].type, 'docs');
  assert.deepEqual(errors, ['two: HTTP 404']);
});

test('refHref and buildStoryHrefs keep base paths', () => {
  assert.equal(refHref({ url: 'http://x/sb', type: 'story', remoteId: 'a--b' }), 'http://x/sb/?path=/story/a--b');
  const hrefs = buildStoryHrefs({ id: 'demo--variants', base: '/sb/', origin: 'http://host', args: 'count:3' });
  assert.equal(hrefs.storyHref, 'http://host/sb/?path=/story/demo--variants&args=count:3');
  assert.equal(hrefs.iframeHref, 'http://host/sb/?path=/story/demo--variants&args=count:3&iframe=1');
  assert.equal(hrefs.docsHref, 'http://host/sb/?path=/docs/demo--docs&args=count:3');
});