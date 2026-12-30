declare global {
  var __STORYCANVAS_TOKEN__: string | undefined;
}

export function agentFetch(input: string, init?: RequestInit): Promise<Response> {
  const url = new URL(input, location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith('/__storycanvas/')) {
    throw new Error('Agent requests must target the local dev server');
  }
  const headers = new Headers(init?.headers);
  if (globalThis.__STORYCANVAS_TOKEN__) headers.set('x-storycanvas-token', globalThis.__STORYCANVAS_TOKEN__);
  return fetch(url, { ...init, headers, redirect: 'error' });
}
