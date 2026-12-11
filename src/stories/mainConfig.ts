import rawMainConfig from 'virtual:sc-main-config';
import { refsFromConfig, type RemoteRef } from './refsPure.ts';

/** ブラウザ側で参照する main config（関数は含まない）。 */
export const mainConfig = rawMainConfig;

/** `.storybook/main.ts` の refs を配列にする。 */
export function configuredRefs(): RemoteRef[] {
  return refsFromConfig(mainConfig.refs ?? {});
}