/**
 * dev サーバー（`/__storycanvas/...` を配る Vite プラグイン）で動いているか。
 * 静的ビルドではマークが無いため、dev 専用 API を最初から呼ばない。
 */
export function hasDevServer(): boolean {
  if (typeof window === 'undefined') return false;
  return (window as unknown as Record<string, unknown>).__STORYCANVAS_DEV_SERVER__ === true;
}
