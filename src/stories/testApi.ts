// `storybook/test` の互換面。Phase 3 では fn を提供し、play / expect は Phase 5 で足す。
export { createSpy as fn, type SpyFn, type SpyCall } from './actions';
