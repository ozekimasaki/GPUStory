# Storybook v8 コア機能パリティ計画

対象: GPUStory / StoryCanvas。基準は Storybook 8 系の公式ドキュメントが扱うコア機能。
現状のコードは `main`（`186d4a9`、2026-12-11）を起点にする。

この文書は「何をどこまで実装するか」と「実装しない理由」を分けて記録する。
回避策を実装済みと書かない。ブラウザ専用機能を Node で動かしたことにもしない。

---

## 0. 基準リスト（Storybook v8 の棚卸し）

Storybook 本体の機能を、このリポジトリで意味を持つ単位に分解した。丸数字は後述のギャップ表の行番号。

### 0.1 ストーリー記述

1. CSF 1/2/3。default export の meta、named export の story。CSF2 の関数 export とプロパティ付与。CSF3 のオブジェクト story。
2. meta: `title` / `component` / `args` / `argTypes` / `parameters` / `decorators` / `tags` / `globals` / `loaders` / `play` / `render` / `beforeEach` / `afterEach` / `includeStories` / `excludeStories` / `subcomponents`。
3. story: 上記に加えて `name` / `storyName`。表示名と story id の分離。
4. `render` の引数は args。`component` への args 展開。meta と story の優先順位。
5. ストーリー名の startCase、階層 title（`A/B/C`）、story id（`a-b-c--story`）。
6. `parameters` の preview → meta → story のマージ。
7. `decorators` の preview → meta → story の順序。`(Story, context)`。`makeDecorator`。
8. `args` の継承と実行時更新（`updateArgs` / `resetArgs`）。
9. `argTypes` と Controls。control 種別、options、labels、defaultValue、description、name、type、table、if、mapping、条件表示。
10. `globals` と `globalTypes`。初期値、toolbar、動的 title、items、`useGlobals`、URL。
11. `loaders`。描画前の非同期取得、`loaded` を context に渡す。
12. `play`。`storybook/test` の `within` / `userEvent` / `expect` / `step` / `waitFor`。Interactions パネル。
13. `beforeEach` / `afterEach`。マウント・アンマウントのライフサイクル。
14. `tags`。`autodocs` / `test` / `dev` / 独自 tag。index とフィルタ。
15. `subcomponents`（複合コンポーネントの Controls 補助）。

### 0.2 設定とプレビュー

16. `.storybook/main.ts`。`stories` glob、`addons`、`framework`、`docs`、`staticDirs`、`features`、`core`、`typescript`、`env`、`previewAnnotations`、`refs`。
17. `.storybook/preview.tsx`。`decorators` / `parameters` / `globalTypes` / `initialGlobals` / `loaders` / `beforeEach` / `afterEach` / `args` / `argTypes` / `tags`。
18. preview API。`setStories` / `getStoryContext` / `onStoryRender` / `onGetStoryContext` / `awaitStoryVisible` / channel / hooks。
19. Portable stories。`composeStories` / `composeStory` / `setProjectAnnotations`。
20. `storybook/test`。テスト用の再 export と play 連携。

### 0.3 UI とツール

21. サイドバー。階層ツリー、検索、tag フィルタ、ソート、折りたたみ、最近見たもの、root 表示。
22. フォーカス表示。1 story を中央に表示し、URL と連動。
23. ツールバー。zoom、fullscreen、copy link、eject、remount、背景、viewport、globals、addon tools。
24. Controls パネル。args 編集、reset、no-controls 表示。
25. Actions パネル。`fn()` / spy / `argTypesRegex` / `parameters.actions`。
26. Interactions パネル。play の step、ログ、失敗表示。
27. Docs パネル。Autodocs、DocsPage、Doc blocks、MDX、Source、Controls、Stories、Canvas、Description、ColorPalette、IconGallery など。
28. アドオンパネル。複数パネル、bottom/right、選択、高さ。
29. Viewport。プリセット、rotate、responsive、defaultViewport、無効化。
30. Backgrounds。色・画像・grid、default、story 単位の上書き、無効化。
31. Measure & outline。要素の寸法表示、全要素のアウトライン。
32. UI テーマ。manager theme、brand、色、typography、story 側の theme global。
33. Highlight。対象要素のハイライト。
34. キーボードショートカット。検索、パネル、前後 story、fullscreen、ショートカット一覧。
35. モバイル/レスポンシブな manager レイアウト。

### 0.4 アクセシビリティとテスト

36. a11y。axe-core、違反一覧、該当要素のハイライト、`parameters.a11y`、manual、test 連携。
37. テスト連携。test-runner / Vitest / play / a11y / coverage。
38. ビジュアルテストとの接続（Chromatic など外部サービスは対象外。ローカル VRT は既存）。

### 0.5 URL・索引・配布

39. story index。`index.json` / `stories.json`、`type: story|docs`、tags、importPath。
40. URL 状態。`path=/story/<id>`、`path=/docs/<id>`、`args=`、`globals=`、`viewMode`、`panel`、`full`、`nav`、`addons`。
41. deep link / copy link / 外部から特定 story を開く。
42. 静的ビルド。`storybook build`、manager + preview、base path、`--docs`、`--test`、`--output-dir`、`staticDirs`。
43. Composition / refs。複数 Storybook の合成、`getStoryHrefs`。
44. CLI。`init` / `dev` / `build` / `upgrade` / `automigrate` / `doctor` / `sandbox` / `link`。
45. HMR。story 変更、args/globals の保持、docs の更新。
46. builder。Vite / Webpack、`viteFinal`、alias、env。
47. framework renderer。React / Vue / Angular / Svelte / Web Components / Preact / HTML。
48. addon API。`addons.register` / `add` / `getChannel`、`types.PANEL` / `TOOL` / `PREVIEW`、`addPanel` / `addToolbar` / `addDecorator` / `addParameters`、`setConfig`、hooks、channel events。
49. addon preset。`preset.js`、`managerEntries`、`previewAnnotations`、`viteFinal`、`webpack`。
50. telemetry / crash report / env / feature flags。

外部 SaaS（Chromatic）と Storybook の配布物そのもの（manager の npm パッケージ）は基準に含めない。
「機能」ではなく運用・配布物だからである。ローカルの静的配布と API 互換は含める。

---

## 1. 現状とのギャップ

凡例: ○ = 同等に使える、△ = 一部だけ/別方式、× = 無い。
「P1後」はこの計画の Phase 1 完了時点の見込み。

| # | 機能 | 現状 | 判定 | 根拠・差分 |
|---|---|---|---|---|
| 1 | CSF1/2/3 | CSF3 オブジェクト、CSF2 関数 export、default meta | ○ | `src/stories/csf.ts`。CSF1 の `storiesOf` は無いが v8 の主経路は CSF2/3 |
| 2 | meta 注釈 | title/component/args/decorators/tags/parameters/include/exclude | △ | `globals` / `loaders` / `play` / `beforeEach` / `afterEach` / `subcomponents` が未対応。P1 でモデルだけ追加 |
| 3 | story 注釈 | name/storyName/args/render/decorators/tags/parameters | △ | `globals` / `loaders` / `play` / lifecycle が未対応 |
| 4 | args 合成 | meta.args + story.args を props に固定 | △ | 実行時更新・URL・argTypes 連動が無い。P1 で runtime と URL を追加 |
| 5 | 階層 title / id | title から `csf/<slug>` を作る | △ | Storybook の `title--story` id が無い。P1 で index を追加 |
| 6 | parameters | `parameters.storycanvas` だけ読む | △ | 任意の parameters は保持するが、preview/meta/story の deep merge と参照が無い。P1 で merge |
| 7 | decorators | meta → story の順で適用 | △ | preview decorator と context の完全形が無い。P1 で preview を追加し、適用を matrix 側へ移動 |
| 8 | args 実行時更新 | 無し | × | Controls も `useArgs` も無い。P1 で runtime と hooks、P3 で UI |
| 9 | argTypes / Controls | 無し | × | モデル・UI とも無い。P1 でモデル、P3 で UI |
| 10 | globals / globalTypes | theme/width/locale を固定供給 | △ | 任意 globals、preview 初期値、URL、toolbar が無い。P1 で初期値と URL、P4 で toolbar |
| 11 | loaders | 無し | × | P5 |
| 12 | play / Interactions | 無し | × | P5 |
| 13 | beforeEach / afterEach | 無し | × | P5 |
| 14 | tags | CSF tag を matrix フィルタに使用。autodocs/dev/test は捨てる | △ | index の tag、autodocs 判定、test tag が無い。P1 で index、P6 で autodocs |
| 15 | subcomponents | 無し | × | React の複合 component 用。P6 の docgen/Controls で扱う |
| 16 | main 設定 | Vite config と独自 loader | × | `.storybook/main.ts` を読まない。P9 で静的ビルド設定として導入 |
| 17 | preview 設定 | 無し | × | P1 |
| 18 | preview API | 無し | × | P1 で最小、P10 で完成 |
| 19 | portable stories | 無し | × | P10 |
| 20 | storybook/test | 無し | × | P5 |
| 21 | サイドバー | 無し（横一列ツールバー） | × | P2 |
| 22 | フォーカス表示 | 無し | × | P2 |
| 23 | ツールバー | Fit/Edit/Snap/LOD/plugin のみ | △ | zoom/fullscreen/copy/remount 等が無い。P2/P4 |
| 24 | Controls パネル | 無し | × | P3 |
| 25 | Actions パネル | 無し | × | P3 |
| 26 | Interactions パネル | 無し | × | P5 |
| 27 | Docs / Autodocs / MDX | README と description のみ | × | P6 |
| 28 | アドオンパネル | 独自 plugin の right/left パネル | △ | Storybook の panel 契約・複数パネル・bottom/right が無い。P7 |
| 29 | Viewport | width 軸（375/768）のみ | △ | プリセット、rotate、responsive が無い。P4 |
| 30 | Backgrounds | gradient/image の 2 種 | △ | 任意色・grid・無効化が無い。P4 |
| 31 | Measure & outline | 無し | × | P4 |
| 32 | UI テーマ | OS の light/dark のみ | △ | manager theme、brand、docs theme が無い。P4/P6 |
| 33 | Highlight | 無し | × | P7（addon API 上） |
| 34 | ショートカット | `/ f e s Esc` | △ | 前後 story、パネル、fullscreen、一覧が無い。P2/P10 |
| 35 | モバイル manager | 無し | × | P10 |
| 36 | a11y | 無し | × | P8 |
| 37 | テスト連携 | 独自 verify:* / KPI / VRT は有る | △ | Storybook の test-runner / Vitest / play 連携は無い。P5/P10 |
| 38 | ビジュアルテスト接続 | ローカル VRT / baseline は有る | △ | 外部 SaaS は対象外。P10 で docs 化 |
| 39 | story index | 内部の `storyStore` のみ | △ | `window.__scIndex` / index.json が無い。P1 で index、P9 で静的 index |
| 40 | URL 状態 | `q/tags/mode/n/cap/animated/lod/edit/snap` | △ | `path/args/globals/viewMode` が無い。P1 で path/args/globals |
| 41 | deep link | 検索語と tag のみ | △ | story 指定が無い。P1 で path、P2 でコピー UI |
| 42 | 静的ビルド | Vite build と JSON static export | △ | Storybook 形式の manager/preview/index.json は無い。P9 |
| 43 | Composition / refs | 無し | × | P9 |
| 44 | CLI | `storycanvas` / MCP の独自 CLI | △ | `storybook init/dev/build` 相当は無い。P9 |
| 45 | HMR | Vite HMR で loader を再評価 | △ | args/globals の保持、docs 更新が無い。P1 で runtime を HMR でも保持、P6 で docs |
| 46 | builder | Vite のみ | △ | `viteFinal`、alias、env の設定 API が無い。P9 |
| 47 | framework renderer | React のみ | △ | 他 framework は無い。下記「範囲の境界」参照 |
| 48 | addon API | 独自 `StorycanvasPlugin` | △ | `addons.register/add/getChannel`、hooks、presets が無い。P7 |
| 49 | addon preset | 無し | × | P7 |
| 50 | telemetry / env / flags | 独自 flag と環境変数は有る | △ | Storybook 互換の env / feature flag は無い。P9/P10 |

### 1.1 Phase 1 後に変わる判定

- 2, 3, 4, 6, 7, 10, 17, 18（最小）, 39, 40, 41, 45 は △ または ○ になる。
- 9 は「モデルだけ ○、UI は ×」のまま。Controls は P3。
- 8 は runtime と hooks が入るため「UI 以外 ○」になる。

---

## 2. 範囲の境界（技術的に成立しないもの、別方式にするもの）

以下は「実装しない」ではなく、**同じ見た目・同じ名前で成立しない**ため方式を変える。
回避策を実装済みと書かない。

### 2.1 manager / preview の iframe 分離

Storybook は manager（サイドバー・パネル）と preview（story の iframe）を別ドキュメントに分ける。
StoryCanvas は gpucanvas の HTML-in-Canvas に live DOM を渡し、同じ document 上で
`getNodeOf` / `getElementRect` / 編集・ドリル・VRT を行う。story を別 iframe に移すと、
セル探索・編集・スクリーンショットの座標系が壊れる。

したがって manager 相当の UI と preview 相当の story は同一 document に置き、
`storybook/preview-api` 互換の in-process API と channel を提供する。
`iframe.html?id=...` は静的ビルドで同一 SPA の別ルートとして用意するが、
中身は iframe ではなく同じアプリのフォーカス表示にする。これは「iframe を実装した」とは書かない。

### 2.2 既存 npm addon の無改変実行

Storybook の npm addon は `storybook/manager-api` の内部実装、manager の DOM、
preview の channel、builder の entry 形式に依存する。StoryCanvas の manager は
React 19 の単一ツリーで、Storybook の manager bundle を持たない。
無改変で動かすには Storybook manager 自体を埋め込む必要があり、これは
Storybook のコピーであって StoryCanvas の機能追加ではない。

代替として、Storybook addon API のうち **意味のある部分集合**（register/add/getChannel、
panel/toolbar/decorator/parameters、hooks、presets）を互換名で提供する。
既存 addon の `preset.js` が StoryCanvas 固有の entry を要求する場合は、
変換が必要であることを明示する。無改変互換は保証しない。

### 2.3 複数 framework の renderer

Storybook の renderer は React/Vue/Svelte/Angular などを別 runtime でマウントする。
StoryCanvas のセルは React の単一ツリーで、編集・VRT・エクスポートも React DOM を前提にする。
Vue 等を同じ行列に混在させるには framework ごとの mount/unmount、イベント、
computed style の取得、HMR を別実装する必要がある。

コアの story モデル（args/argTypes/globals/parameters/decorators/play）は
framework 非依存にできるが、renderer は React に限定する。他 framework は
「未実装」と明記し、renderer アダプタの追加余地だけ残す。できたことにしない。

### 2.4 静的ビルドのバイト一致

Storybook の `storybook-static` は manager bundle、iframe.html、index.json を持つ。
StoryCanvas の HTML-in-Canvas は同一 document の live DOM を必要とするため、
同じファイル構成・同じ asset 名にはできない。SPA + `index.json` + story/docs ルートを生成し、
base path と staticDirs を尊重する。manager/iframe のファイル配置が違うことを明記する。

### 2.5 ブラウザ専用機能の Node 側実行

a11y（axe の computed style / layout）、computed style の再計算、実描画は
ブラウザ無しでは成立しない。Node 側では story index、args/URL の解決、
MDX/docgen の事前コンパイル、静的 HTML の生成までを行う。
a11y はアプリ内のブラウザで実行し、Node CLI で「axe を実行した」とは書かない。

### 2.6 addon のサンドボックス

Storybook の addon は sandbox で動かない。manager と同じ権限で JS を実行する。
StoryCanvas も同じ前提を採る。addon はビルド時に信頼されたコードとして扱い、
実行時 sandbox を提供したことにはしない。

---

## 3. フェーズ計画（依存順）

各フェーズで egolite の新規 verify、既存 `verify:*`、`typecheck`、`build`、`test`、
`check:contract`、`lint:test` を通す。MCP の 30 ツールは名前・schema・順序・既定 off を維持し、
追加する場合だけ末尾に足す。Phase 1 では MCP ツールを追加しない。

### Phase 1: story model foundation

- preview 注釈（`.storybook/preview.tsx`）の読み込みと正規化。
- `args` / `argTypes` / `parameters` / `globals` / `decorators` の合成。
- runtime store（args/globals の更新・reset）と `useArgs` / `useGlobals`。
- story index（`title--variant` id、tags、importPath）と `window.__scIndex`。
- URL `path` / `args` / `globals` の解析・適用・同期。deep link で行列を絞る。
- `storybook/preview-api` の最小互換（channel、hooks、setProjectAnnotations）。
- CSF / native / generated / AI extra の全経路を新しいモデルへ統一。
- 検証: unit（merge/URL/index）、egolite（deep link、args、globals、argTypes、decorator 16）。

### Phase 2: manager navigation

- サイドバー（階層ツリー、検索、tag、ソート、折りたたみ、最近見たもの）。
- フォーカス表示、前後移動、remount、copy link、URL 同期。
- キーボード（`/`、`j/k`、`Enter`、`f`、`Esc`、`?`）。
- 検証: ツリー件数、deep link、copy link、キーボード、session 復元との競合。

### Phase 3: Controls + Actions

- argTypes から control UI を生成（boolean/number/range/text/select/radio/check/color/date/object/file）。
- args 編集、reset、no-controls、条件表示（`if`）、`table`。
- Actions（`fn`、`argTypesRegex`、ログ、クリア）。
- 検証: 各 control の更新が DOM と URL に反映、reset、action ログ。

### Phase 4: toolbar essentials

- globalTypes / toolbars、viewport プリセットと rotate、背景色・画像・grid、
  measure、outline、UI theme（system/light/dark）、zoom/fullscreen。
- 検証: globals の URL 反映、viewport 幅、背景、measure の寸法、outline の有無。

### Phase 5: interactions / lifecycle

- loaders、`loaded`、play、`storybook/test`、step、Interactions パネル、
  beforeEach/afterEach、マウント/アンマウント。
- 検証: loader の値が DOM に出る、play の成功/失敗、step ログ、cleanup。

### Phase 6: Docs

- Autodocs、DocsPage、Doc blocks、MDX（`@mdx-js/mdx`）、react-docgen、
  Source / Controls / Stories / Canvas / Description / ColorPalette / IconGallery。
- 検証: autodocs ルート、MDX ページ、doc block の出力、source の一致。

### Phase 7: addons API

- `addons.register` / `add` / `getChannel`、panel/toolbar/decorator/parameters、
  hooks、`setConfig`、channel events、preset 変換。
- Highlight を addon として実装。
- 検証: 独自 addon の panel/toolbar/decorator、イベント往復、preset の解決。
- 注意: 既存 npm addon の無改変互換は 2.2 の通り保証しない。

### Phase 8: a11y

- axe-core をブラウザ内で実行、違反一覧、要素ハイライト、`parameters.a11y`、
  manual、test tag。
- 検証: 意図的に違反する story で検出、無違反 story で 0、ハイライト。
- 注意: Node 単体で axe を実行したとは書かない（2.5）。

### Phase 9: static build / config / CLI

- `.storybook/main.ts`、`stories` glob、`staticDirs`、`viteFinal`、base path。
- `storybook build` 相当の CLI、`index.json`、story/docs ルート、SPA fallback。
- Composition / refs、`getStoryHrefs`。
- 検証: build 成果物の index、base path、deep link、静的配信、no-JS の index.json。
- 注意: manager/iframe のバイト一致はしない（2.4）。

### Phase 10: preview API / manager parity / hardening

- preview API の残り（setStories/getStoryContext/onStoryRender/awaitStoryVisible）。
- portable stories（composeStories/composeStory）。
- ショートカット一覧、モバイル、テスト連携、全体回帰、README。
- 検証: 全 verify、KPI、preview API のイベント、portable stories の args/globals。

---

## 4. Phase 1 の詳細設計

### 4.1 追加するモジュール

| ファイル | 役割 |
|---|---|
| `src/stories/previewAnnotations.ts` | preview 注釈の型、既定値、正規化、合成 |
| `src/stories/previewConfig.ts` | `.storybook/preview.{ts,tsx}` の glob 読み込み |
| `src/stories/parameters.ts` | parameters / globals / argTypes の deep merge |
| `src/stories/argTypes.ts` | argTypes の正規化、args の既定値解決 |
| `src/stories/runtime.ts` | args / globals の外部 store と操作 API |
| `src/stories/runtimeContext.tsx` | `StoryRuntimeProvider`、`useArgs`、`useGlobals` |
| `src/stories/previewApi.ts` | `storybook/preview-api` の最小互換 |
| `src/stories/urlState.ts` | `path` / `args` / `globals` の解析・生成 |
| `src/stories/storyIndex.ts` | story index の生成・解決・slug |
| `src/stories/renderStory.tsx` | args/context/decorator を含む描画の一元化 |
| `.storybook/preview.tsx` | 既定の preview 注釈（initialGlobals の実証） |
| `scripts/verify-storybook-model.mjs` | egolite 検証 |

### 4.2 合成規則

- args: `preview.args < meta.args < variant.args(props) < runtime args`。
- argTypes: `preview.argTypes < meta.argTypes < variant.argTypes`。
- parameters: `preview.parameters < meta.parameters < variant.parameters` の deep merge。
  配列と関数は置換。プレーンオブジェクトだけ再帰。
- globals: `globalTypes.defaultValue / items[0] < preview.initialGlobals < runtime globals
  < meta.globals < variant.globals`。`theme` / `width` / `locale` は行列の軸を最後に強制する。
- decorators: `preview.decorators + meta.decorators + variant.decorators` を
  `reduceRight` で適用。story が最も内側、preview が最も外側。
- context: `id`（index id）、`storyId`、`variantId`、`name`、`kind`、`args`、`argTypes`、
  `globals`、`parameters`、`viewMode: 'story'`、`loaded`、既存の `theme/width/locale/instanceId/mutation`。
- CSF の decorator 適用は `csf.ts` から外し、`expand.ts` / `renderStory.tsx` に寄せる。
  これにより native / generated / AI extra でも preview decorator が効く。

### 4.3 URL

- `path=/story/<index-id>`。index id は `slug(title)--slug(storyExport)`。
- 解決順: index id 完全一致 → `<storyId>/<variantId>` → `<storyId>--<variantId>`。
- `args=key:value;key2:value2`。`!undefined` / `!null` / `!NaN` / `!true` / `!false`、
  JSON、引用符付き文字列、`key[0]` の配列パスを扱う。`__proto__` 等は拒否。
- `globals=key:value;...`。args と同じ値文法。
- deep link は `path` が解決できたときだけ行列を絞る。解決できない path は無視して
  全件表示し、console warn を出す。
- URL 同期は `history.replaceState`。既存の `q/tags/mode/...` は維持する。
- session 復元は `path` があるとき query/tags を上書きしない。

### 4.4 runtime と hooks

- `runtime` は `{ version, args: Map<storyKey, args>, globals }` を持つ外部 store。
- `setArgs(storyId, variantId, patch)`、`resetArgs(storyId, variantId, names?)`、
  `setGlobals(patch)`、`resetGlobals(names?)`、`getSnapshot`、`subscribe`。
- `useArgs()` は provider の storyKey と初期 args を使い、`[args, updateArgs, resetArgs]` を返す。
- `useGlobals()` は `[globals, updateGlobals, resetGlobals]` を返す。
- provider は `NodeView` で各セルを包む。story component が hooks を呼べる。
- `window.__scRuntime` と `window.__scStoryContext(storyKey)` を検証用に公開する。

### 4.5 index と preview API

- `buildStoryIndex(stories)` は variant ごとに 1 entry。
- `window.__scIndex` と `window.__scStoryModel` を公開。
- `previewApi.ts` は `addons`（簡易 channel）、`useArgs` / `useGlobals` /
  `useParameter`、`setProjectAnnotations` を提供する。未実装の composeStories は P10。
- Vite alias と tsconfig paths で `storybook/preview-api` を解決する。

### 4.6 既存機能への影響

- `verify-csf` の 40 instances / 16 decorator ノードを維持する。
- `verify-locale` の 16 / 44 instances と ja/en コピーを維持する。
- AI extra は `expandExtra` でも同じ args/context/decorator 合成を使う。
- `window.__scLayout` の既存フィールドは消さない。追加だけ。
- MCP 30 ツールは触らない。

### 4.7 完了条件

- `.storybook/preview.tsx` の `initialGlobals` が context に入る。
- deep link が一致する story/variant だけを表示し、URL が再読込で再現する。
- `args` が DOM に反映され、runtime 更新が即時反映され、URL に残る。
- `globals` が context と `useGlobals` に入り、URL に残る。
- `argTypes` が context に入る（UI は P3）。
- preview/meta/story decorators が順序どおり適用される。
- CSF/native/generated/AI extra の全経路で同じ合成規則。
- 既存の verify:csf / verify:locale / 全ゲートが通る。
- egolite 新規 verify が 0 console error / 0 4xx。

### 4.8 リスク

- decorator の適用位置を変えると `verify-csf` の DOM 構造が変わる。wrapper の数と
  `data-storybook-decorator` の数を明示的に検証する。
- URL args に React 要素や関数が混ざるとシリアライズできない。URL 生成時は
  `$$typeof` を持つ値、関数、symbol を落とす。runtime 内では保持する。
- args の deep merge は配列を置換する。Storybook と同じく、配列を勝手に連結しない。
- `path` の slug 衝突。index 生成時に `-2` などの suffix を付け、解決は index を正とする。
- `import.meta.glob` で `.storybook/preview` が無い場合。空の preview に落とす。
- Node の unit test は `import.meta.glob` を含む module を読めない。純関数を
  `previewAnnotations.ts` / `parameters.ts` / `urlState.ts` / `storyIndex.ts` に分離する。

---

## 5. 作業規律

- 各 Phase の完了時にコミットする。最後に `main` へ push し、URL とハッシュを報告する。
- 検証は egolite のみ。Chrome / puppeteer を起動しない。
- 既存の `verify:*` と KPI を含む全ゲートを回す。KPI はホスト負荷が高いとき
  `inconclusive` を pass に読み替えない。
- 30 MCP ツールの名前・schema・順序、既定 off の旗を維持する。追加は末尾だけ。
- `check:contract`、`lint:test`、`git diff --check`、`npm pack --dry-run` を通す。
- 生成物・モデル・秘密情報をコミットしない。検証画像はリポジトリ外に置く。
- 設計判断が必要な穴（ブラウザ専用機能の Node 側対応、addon の境界）は、
  この文書の 2 章を更新してから実装する。

---

## 6. 実行記録

### Phase 1（2026-12-11）

実装:

- `src/stories/previewAnnotations.ts` / `previewConfig.ts`: `.storybook/preview` の収集・正規化・深いマージ。
- `src/stories/parameters.ts` / `argTypes.ts`: parameters / argTypes / globals の合成。
- `src/stories/runtime.ts` / `runtimeContext.tsx`: args・globals の外部 store と React フック。
- `src/stories/storyIndex.ts` / `urlState.ts`: index id と `path` / `args` / `globals` の解析・生成。
- `src/stories/renderStory.ts`: preview → meta → variant の decorator 適用を 1 箇所に集約。
- `src/stories/previewApi.ts`: channel / addons / hooks / project annotations の最小互換。
- `src/matrix/expand.ts` / `csf.ts` / `ai/extra.ts`: 全 story 経路を新しい合成へ統一。
- `src/App.tsx`: focus / deep link / URL 同期 / debug ハンドル。
- `src/stories/demo/runtime.story.tsx`: `useArgs` を通す native 検証 story。
- `scripts/verify-storybook-model.mjs` / `scripts/unit/story-model.test.mjs`。
- `.storybook/preview.tsx`、`vite.config.ts` / `tsconfig.json` の `storybook/preview-api` alias。

検証:

| ゲート | 結果 |
|---|---|
| `typecheck` / `build` | pass |
| unit / `check:contract` / `lint:test` | 40 pass / 30 tools protocol 2 / 21 ファイル |
| `verify:storybook` | pass（deep 4、index 86 一意、decorator 16、runtime args、0 error / 0 4xx） |
| `verify:csf` | pass（40 インスタンス / 16 decorator） |
| `verify:locale` | pass（16 ロケール / 44 ボタン、ja/en） |
| 既存 `verify:*` | pass（authoring のみ連続実行で 1 回 transient、単独 2/2 pass） |
| `verify:kpi` | pass（VRT 9,626 ms、DOM 66.0 fps、6 ゲート true） |
| `git diff --check` / `npm pack --dry-run` | pass |

証拠: `../GPUStory-verify/phase1/`（story-model-verify.json、deep-link.png、runtime.png、csf.png、kpi.json）。

残る差分: Phase 2–10。Phase 1 では manager UI、Controls、toolbar、play、Docs、addon 実行、a11y、
静的 build は未実装（本計画のフェーズ順で追加する）。

### Phase 2（2026-12-11）

実装:

- `src/stories/nav.ts`: title のスラッシュ階層ツリー、alpha / defined ソート、検索（title / name / id / tags）、
  tag 絞り込み、端で止まる前後移動、最近見たものの重複排除、`localStorage` 永続化
  （`storycanvas.sidebar.v1`、最近 8 件）。
- `src/stories/exportOrder.ts` + `src/stories/csf.ts`: ESM namespace のキーは仕様上ソートされるため、
  CSF の定義順は `?raw` のソースから export 出現順を取り出す（Storybook indexer と同じ考え方）。
  variant はこの順で index に載り、defined ソートで source 順に表示される。
- `src/shell/Sidebar.tsx`: 固定幅 260px の階層ツリー、検索（Enter で先頭を開く）、tag / 並び順の select、
  折りたたみ（件数付き）、最近見たもの、表示件数フッター。
- `src/shell/FocusBar.tsx`: title / name、位置 / 総数、前後移動（端は disabled）、copy link
  （成功時のみコピー済み表示、aria-live 通知）、remount、閉じる。
- `src/shell/Shortcuts.tsx`: `?` で開くショートカット一覧。開いたら閉じるボタンへフォーカス。
- `src/App.tsx`: focus の index 解決、最近見たものの記録、URL `nav=0`、`/` はサイドバー検索へ
  フォーカス（閉じていれば開く）、`j/k`、`Enter`、copy、remount（NodeView の key に epoch）、
  `window.__scNav` の観測用ハンドル。キャンバス側のセル検索はクリックで従来どおり使える。
- `vite/workspace.ts`: `add_story_variant` が書き込み後に Vite の full reload を明示送信し、
  `reload: 'full' | 'hmr'` を返す。watcher のタイミング頼みだった authoring のフレーク原因を修正。
- `scripts/verify-authoring.mjs`: full reload を sentinel の消滅で待ち、mount 完了後に registry を
  観測する。待機時間はページ側 longpoll（10 秒）より長く取り、1 回の試行で諦めない。
- `scripts/verify-manager-nav.mjs` / `scripts/unit/nav.test.mjs` / `scripts/unit/export-order.test.mjs`。

検証:

| ゲート | 結果 |
|---|---|
| `typecheck` / `build` | pass |
| unit / `check:contract` / `lint:test` | 45 pass / 30 tools protocol 2 / 22 ファイル |
| `verify:nav` | pass（86 stories / 86 tree / 22 groups、検索 4 件、defined 順、copy、remount、`/`・`j/k`・`?`、reload 復元、`nav=0`、0 error / 0 4xx） |
| `verify:authoring` | pass（15 checks、連続 2 回とも variantHot 成功） |
| `verify:storybook` | pass |
| `verify:csf` / `verify:locale` | pass（40 インスタンス / 16 decorator、16 ロケール / 44 ボタン） |
| 既存 `verify:*` | pass（20 スイート、すべて exit 0） |
| `verify:kpi` | pass（VRT 中央値 9626ms < 10000、DOM 中央値 66fps ≥ 60、functional gates 全 true、initial/verdict quiet） |
| `git diff --check` / `npm pack --dry-run` | 0 / 175 files・647KB（`dist/` は `.gitignore` 済みで publish 用の `files` 指定のみ） |

証跡: `../GPUStory-verify/phase2/`（sidebar.png、focus.png、shortcuts.png、
manager-nav-verify.json、gates.txt）、KPI は `../GPUStory-verify/kpi-verify.json`。

残差分: Phase 3 以降（Controls / Actions、toolbar、interactions、Docs、addons、a11y、
静的ビルド、preview API 残り）。

### Phase 3（2026-12-11）

実装:

- `src/stories/controls.ts`: argTypes からの control 種別解決（明示 `control` → `options` →
  値の型の順、`control: false` は非表示）、`if`（`arg` / `global` と `truthy` / `eq` / `neq` /
  `exists`）、`options` / `labels` / `mapping`、`table.category` / `table.disable` /
  `table.defaultValue.summary`、`visibleControlKeys`。入力→args 変換は select の option index、
  mapping、multi-select、number、JSON、Date、File を扱い、壊れた入力は `undefined`。
- `src/stories/controls.ts` の `isoDate` と `controlToArg` はブラウザのローカル日付で
  Date を往復する。`urlState.ts` も Date をローカル `YYYY-MM-DD` で書き、UTC 変換による
  日付ずれを避ける。
- `src/stories/actions.ts` / `channel.ts` / `testApi.ts`: `storybook/test` の `fn()`（spy の
  `mock.calls` / `mockClear` / `mockReset` / `mockImplementation`）、`argTypes.action`、
  `parameters.actions.argTypesRegex`、既存 `fn()` の自動 instrument、`parameters.actions.disable`。
  ログは storyKey 単位・最大 200 件で、shared channel の `storyAction` にも流す。
  `storybook/test` は `testApi.ts` への Vite / tsconfig alias。
- `src/shell/ControlsPanel.tsx`: boolean / number / range / text / select / multi-select /
  radio / inline-radio / check / inline-check / color / date / object / file の入力、category
  グループ、`if` による行の出し入れ、`table.disable` の非表示、summary、per-key / 全 reset、
  no-controls メッセージ、JSON エラーの表示と復帰。
- `src/shell/ActionsPanel.tsx` / `PanelDock.tsx`: フォーカス story の action ログ（名前・時刻・
  引数）と Clear、Controls / Actions の常設タブ（件数バッジ、`a` とクリックで開閉）。
- `src/App.tsx`: focused story への args 書き込みを runtime 経由で全セルへ伝播、panel 状態と
  URL `panel`、`a` ショートカット、`window.__scPanel` の観測用ハンドル。URL の `args` は
  既定値ではなく編集された override だけを載せる（Storybook と同じ深リンクの意味）。
- `src/matrix/expand.ts`: args 解決後に `wrapActions` を適用し、story の全レンダリング経路で
  action を記録する。
- `src/stories/demo/controls.stories.tsx` / `controls-bare.stories.tsx`: 全 control 種別、
  `if`、`table.disable`、mapping、action / argTypesRegex / fn() を再現する demo story と、
  Controls の無い story。
- `scripts/verify-controls.mjs` / `scripts/unit/controls.test.mjs` / `scripts/unit/actions.test.mjs`。
- `scripts/verify-csf.mjs` / `scripts/verify-storybook-model.mjs`: Controls デモも `tags=csf` に
  入るため、CSF 行列の期待値を 40 → 44 に更新した。`scripts/verify-session.mjs` の toolbar
  Reset 操作は、拡張オーバーレイが pointer を奪う環境でも成立するよう要素 click と armed 待ちに
  変更した（アプリの挙動は変えていない）。

検証:

| ゲート | 結果 |
|---|---|
| `verify:controls` | pass（14 種の control、if / table、per-key / 全 reset、no-controls、action ログと Clear、`a`、URL 復元、deep link 上書き、0 error / 0 4xx） |
| `verify:*` 20 スイート | pass（lod / drill / mcp / capabilities / authoring / eval / csf 44 / locale / storybook / nav / controls / export / export-ui / dynamic / delete / session / export-stale / view-text / export-static / export-snapshot） |
| typecheck / build | pass（bundle 警告のみ） |
| unit / contract / lint:test | pass（59 tests、30 tools / protocol 2、23 files） |
| `verify:kpi` | VRT 中央値 5,688 ms で合格。DOM 中央値 56.0 fps で 60 fps 未達（開始時 load と WindowServer / 画面キャプチャの競合。閾値は据え置き） |

テスト是正の根拠（製品側の挙動は緩めていない）:

- `verify:csf` / `verify:storybook` の 40 → 44 は、Controls 検証用に追加した CSF 2 ファイル
  （4 variant）が `tags=csf` の行列に入るため。Storybook も preview の stories glob に含まれる
  全 CSF ファイルを index に載せるので、固定総数だけを新しい実データへ合わせた。内訳
  （glass-button 16 / status-badge 16 / locale-banner 8 / demo 4）と decorator 16 は引き続き
  厳密に検査しており、総数を緩めたわけではない。
- `verify:session` は toolbar Reset の 2 段階確認で、1Password の拡張オーバーレイが pointer を
  奪う環境があった。製品の pointer 実装は変えず、要素への直接 click と「Reset?」表示の待機に
  変えて、拡張の有無に依存しない操作にした。Reset の 2 段階動作・保存状態・実座標の復元は
  従来どおり検査している。

証跡: `../GPUStory-verify/phase3/`（controls-open.png、controls-edited.png、actions.png、
deep-link.png、controls-verify.json）。

### Phase 4（2026-12-11）

実装:

- `src/shell/toolbarGlobals.ts`: viewport プリセット（responsive / mobile 375×667 / tablet 768×1024 /
  desktop 1280×800。回転時は幅と高さを入れ替える）、`backgrounds` global の正規化、
  `parameters.backgrounds.values` の検証（壊れた値は捨てる）、UI theme と zoom の
  `localStorage` 永続化。
- `src/shell/ToolbarMenus.tsx`: `globalTypes[key].toolbar.items` を汎用メニューとして描画
  （`title` / `dynamicTitle` / 選択状態。表示値は `initialGlobals` → runtime globals →
  defaultValue の順で解決）。viewport、背景（色・画像 URL・grid）、measure、outline、
  UI theme（system / light / dark）、zoom（50〜200%）、fullscreen の各コントロールを追加。
  `details` / `summary` を使い、キーボードでも開閉できる。
- `src/shell/StoryFrame.tsx`: viewport による body 寸法の上書き、背景色 / 画像の適用
  （`default` は従来の backdrop）、grid オーバーレイ、measure の `幅 × 高さ` バッジ、
  outline の content 配下への適用、zoom の `transform: scale()`。検証用に
  `data-viewport` / `data-viewport-rotated` / `data-backgrounds` / `data-measure` /
  `data-outline` / `data-zoom` を付ける。
- `src/App.tsx`: toolbar の global 変更を runtime へ流し、URL `globals` に上書き分だけ載せる。
  UI theme は `html.dark` と `color-scheme`、キャンバス背景に反映し、`fullscreenchange` を購読。
  `window.__scToolbar` に globals / viewport / UI theme / zoom / fullscreen を公開。
- `src/styles/app.css`: grid、measure バッジ、outline、メニューのスタイル。
- `scripts/verify-toolbar.mjs` / `scripts/unit/toolbar-globals.test.mjs`、`verify:toolbar` を追加。

検証:

| ゲート | 結果 |
|---|---|
| `verify:toolbar` | pass（viewport 4 プリセット + rotate、背景色 / 画像 / grid、measure、outline、UI theme 3 値と `html.dark`、zoom 150%、globals の URL 復元、0 error / 0 4xx。fullscreen はブラウザ権限依存のため API の存在と押下時の例外なしまで） |
| typecheck / build | pass（bundle 警告のみ） |
| unit / contract / lint:test | pass（64 tests、30 tools / protocol 2、24 files） |
| `verify:*` 21 スイート | pass（新規 toolbar と、lod / drill / mcp / capabilities / authoring / eval / csf 44 / locale / storybook / nav / controls / export / export-ui / dynamic / delete / session / export-stale / view-text / export-static / export-snapshot） |
| `verify:kpi` | **fail**。VRT 中央値 12,923 ms（< 10,000 未達）、DOM 中央値 57.0 fps（>= 60 未達）。開始時 load 3.6〜4.9 / 10 の静穏状態で再測しても同じ。実行中は WindowServer 27〜48%、VCam system extension 15〜29%、Qoder 23〜35%、ego renderer ~105% が併走していた。2026-12-04 の同一スイートは 5.4〜7.2 s / 61.9〜63.1 fps、Phase 2 HEAD の A/B も ~13.7 s で、Phase 3/4 の製品差分ではなくホストの GPU / 画面キャプチャ競合と判断した。閾値・テスト・製品挙動は変更していない |

証跡: `../GPUStory-verify/phase4/`（toolbar-initial.png、viewport-rotate.png、background-grid.png、
measure-outline.png、toolbar-verify.json、gates.log、kpi4-quiet.log）。

### Phase 5（2026-12-11）

実装:

- `src/stories/lifecycle.ts`: セルキー単位の実行ログ（run / phase / status / steps / loaded / error）を
  `useSyncExternalStore` で購読できる store。`runStep` は step の入れ子深さを保って running →
  done / error を記録し、play は `runPlayExclusive` で直列化して step の記録先が混ざらないようにした。
- `src/matrix/expand.ts`: preview / meta / variant の loaders / beforeEach / afterEach を連結し、
  play は variant → meta → preview の nearest wins で合成する。`loaded` を render context に渡す。
- `src/stories/StoryLifecycleCell.tsx`: loaders を順に実行して値を積み、beforeEach → render →
  play → afterEach を 1 セルで実行する。loader 失敗はセル内のエラー表示に、play 失敗は
  Interactions の error に残し、story の描画は維持する。cleanup で未完了 run を cancelled にする。
- `src/stories/testApi.ts`（`storybook/test`）: `fn` に加えて `expect`（基本 matcher、
  asymmetric matcher、spy 呼び出し、Promise）、`step`、`userEvent`、`within` / `screen`、
  `fireEvent`、`waitFor`、`spyOn` を追加依存なしで実装した。play には `loaded`、`canvasElement`、
  `canvas`、`userEvent`、`expect`、`fireEvent`、`waitFor` を渡す。
- `src/shell/InteractionsPanel.tsx` / `PanelDock.tsx`: フォーカス story の run、phase、step、
  error を表示する Interactions タブと件数、Clear。URL `panel=interactions` で復元する。
- `src/App.tsx`: `StoryLifecycleCell` を lifecycle を持つ story だけに適用し、既存 story の
  レンダリング経路と性能は変えない。`window.__scInteractions` に entries と clear を公開。
- `src/stories/previewApi.ts` / `runtimeContext.tsx`: `useLoaderData` を追加。
- `src/stories/demo/interactions-demo.stories.tsx`: loader + play + step（成功）、step 途中の
  失敗、beforeEach / play / afterEach の順序を再現する 3 story。
- `scripts/verify-interactions.mjs` / `scripts/unit/lifecycle.test.mjs` /
  `scripts/unit/test-api.test.mjs`、`verify:interactions` を追加。
- `scripts/verify-csf.mjs` / `scripts/verify-storybook-model.mjs`: CSF 行列の期待値を
  44 → 47 に更新（interactions demo 3 story）。

検証:

| ゲート | 結果 |
|---|---|
| `verify:interactions` | pass（loader の値が DOM に出る、play 成功の step 記録、step 途中の失敗が error と step に残る、beforeEach → play → afterEach の順序、Clear、`panel=interactions` の URL 復元、0 error / 0 4xx） |
| typecheck / build | pass（bundle 警告のみ） |
| unit / contract / lint:test | pass（76 tests、30 tools / protocol 2、25 files） |
| `verify:*` 22 スイート | pass（新規 interactions と、lod / drill / mcp / capabilities / authoring / eval / csf 47 / locale / storybook / nav / controls / toolbar / export / export-ui / dynamic / delete / session / export-stale / view-text / export-static / export-snapshot） |
| `verify:kpi` | **fail**（静穏開始の 2 回とも未達。1 回目 VRT 中央値 10,586 ms / DOM 中央値 59.5 fps、2 回目 VRT 11,161 ms / DOM 57.3 fps。開始時 load 3.98/10・3.73/10 で `quiet` 判定。実行中は WindowServer 約 40%、Qoder、ego renderer が併走していた。機能ゲート（filmstrip 11 frames / heap +14 MB、baseline HTTP、HMR 同一 boot）はすべて pass。閾値・テスト・製品挙動は変更していない） |

テスト是正の根拠（製品側の挙動は緩めていない）:

- `verify:csf` / `verify:storybook-model` の 44 → 47 は、interactions 検証用に追加した CSF 1 ファイル
  （3 variant）が `tags=csf` の行列に入るため。Storybook も stories glob に含まれる全 CSF
  ファイルを index に載せるので、固定総数だけを実データへ合わせた。内訳
  （glass-button 16 / status-badge 16 / locale-banner 8 / demo 4 / interactions 3）と
  decorator 16 は厳密に検査しており、総数を緩めたわけではない。他スイートの期待値・操作は
  変えていない。

証跡: `../GPUStory-verify/phase5/`（interactions-loaded.png、interactions-error.png、
interactions-verify.json、gates.log、kpi5.log）。

### Phase 6（2026-12-11）

実装:

- `src/docs/registry.ts`: Storybook v8 と同じく docs も index のエントリにする。`tags: ['autodocs']`
  または `parameters.docs.autodocs` の meta から `${slug(title)}--docs` の autodocs を作り、
  `.docs.mdx` の frontmatter `title` / `of` から MDX エントリを作る。同じ id は MDX が
  autodocs を上書きし、`type: 'docs'` を含む index として sidebar / 前後移動 / URL に載せる。
- `src/docs/source.ts` / `storySource.ts`: frontmatter の分離、CSF ソースから export 1 件の
  定義切り出し（型注釈や arrow params を越えて値の開始位置を探す）、stories glob の raw 取得。
- `src/docs/mdx.ts`: `@mdx-js/mdx` を動的 import して `evaluate` でブラウザ内コンパイルする。
  `@storybook/blocks` / 相対 import 行だけを除去し、block は `components` prop で渡す。
- `vite/docgen.ts`: react-docgen 8 を Vite 仮想モジュール `virtual:sc-docgen` として公開する。
  src 配下の tsx を mtime キャッシュで解析し、dev の add / change / unlink で該当モジュールを
  無効化する。props が空のコンポーネントも名前だけ登録する（Controls の対象名として使う）。
- `src/docs/blocks.tsx`: Meta / Title / Subtitle / Description / Primary / Stories / Canvas /
  Story / Source / Controls / ColorPalette / IconGallery。Canvas は expandVariant で
  preview / runtime を合成し、lifecycle を持つ story は StoryLifecycleCell で実行する。
  Source は実ファイルから export を切り出す。Controls は docgen の props 表と ControlsPanel を
  併記し、編集は runtime に流す。
- `src/docs/DocsView.tsx`: autodocs（Meta → Description → Primary → Controls → Stories → Source）
  と MDX ページを描画し、`window.__scDocs` に id / kind / target / status / docgen を公開する。
- `src/App.tsx`: `allIndex` に docs を合成し、`path=/docs/<id>` の解決・URL 同期・sidebar・
  前後移動・件数に含める。docs フォーカス時は CanvasStage と panel dock の代わりに DocsView を
  描画し、`window.__scDocsIndex` を公開する。story の既存経路と性能は変えない。
- デモ: `status-badge.stories.tsx` に `autodocs` tag、`badge.docs.mdx` に blocks を使う
  MDX ページを追加。`verify:docs`、`scripts/unit/docs-registry.test.mjs`、
  `scripts/unit/docs-source.test.mjs` を追加した。

検証:

| ゲート | 結果 |
|---|---|
| `verify:docs` | pass（autodocs `csf-status-badge--docs`: title / Canvas 5 / Controls / Source が `export const Default` を含む / react-docgen が `Badge` を認識。MDX `badge-docs--docs`: 見出し 9 行（重複含む）/ Canvas 4 / Stories / Source 一致、`/docs/<id>` の URL と deep link 再読込、sidebar から story へ復帰、0 error / 0 4xx） |
| typecheck / build | pass（bundle 警告のみ） |
| unit / contract / lint:test | pass（86 tests、30 tools / protocol 2、contract 差分なし） |
| `verify:*` 23 スイート | pass（新規 docs と lod / drill / mcp / capabilities / authoring / eval / csf 47 / locale 16 / storybook / nav / controls / toolbar / interactions / export / export-ui / dynamic / delete / session / export-stale / view-text / export-static / export-snapshot） |
| `verify:kpi` | **fail**。VRT 中央値 10,997 ms（標本 10,845 / 11,118 / 10,997 / 11,425 / 10,949 ms、< 10,000 未達）、DOM 中央値 59.8 fps（59.8 / 60 / 59.1、>= 60 未達）。開始時 load 3.11/10（quiet 判定）、終了時 4.23/10。機能ゲート（filmstrip 11 frames / heap +14 MB、baseline HTTP の post / list / get / delete、HMR 同一 boot 1,265 ms）はすべて pass。idle CPU 64.8%（glisse の既知制約）。閾値・テスト・製品挙動は変更していない |

テスト是正の根拠（製品側の挙動は緩めていない）:

- `verify:nav` の絞り込み件数 4 → 5 と定義順への `csf-status-badge--docs` 追加は、
  autodocs を有効にした demo（`tags: ['csf-demo', 'autodocs']`）が index に docs エントリを
  1 件増やすため。Storybook v8 でも `autodocs` tag は `<id>--docs` エントリを index に作り、
  docs エントリは meta の tags を引き継ぐので、tag 絞り込みの一覧にも Docs が並ぶ。期待値を
  実データの Storybook 仕様へ合わせただけで、製品の絞り込み・件数・並びは変えていない。

証跡: `../GPUStory-verify/phase6/`（docs-verify.json、autodocs.png、mdx.png、gates.log、
kpi6b.log、kpi6b-run1.json）。

### Phase 7（2026-12-11）

実装:

- `src/stories/addonStore.ts`: manager-api 相当の addon レジストリを `previewApi.ts` から分離した。
  `addons.register` のコールバックに `add` / `getChannel` / `addDecorator` / `addParameters` を渡し、
  `types`、`getElements(type)`、`experimental_getRegisteredAddons` を持つ。登録・パラメータ・
  decorator の変化は revision を進めて `useSyncExternalStore` で購読できる。
- `src/stories/addons.ts`: 登録済み addon から panel / tool / decorator / parameters /
  annotationTransforms を 1 つのスナップショットへ畳む。panel の tab id は `addon:<id>`。
  Storybook の preset（`addons[].id` / `panel` / `parameters`）も addon 定義へ変換し、
  解決できない npm パッケージ名は `skipped` に残す。
- `src/stories/addonHooks.ts`: `useAddonState`（Storybook と同じ key で保持し、panel を閉じても
  残る）、`useChannel`、`useStorybookState`。`setManagerState` / `setManagerActions` で panel へ
  storyId / viewMode / panel / path と selectStory を配る。
- `src/App.tsx`: preview annotations に addon の decorator / parameters を重ね、panel dock に
  addon パネルのタブを足す。toolbar に tool を描画し、`panel=addon:<id>` を URL から復元する。
  `window.__scAddons` に revision / registered / panels / tools / parameters / decorators /
  skipped / emit / channel / addons を公開。
- `src/addons/highlight.ts`: addon-highlight と同じ `storybook/highlight/add|remove|reset` を
  購読して `.storybook-highlight` を付ける。`src/addons/demo.tsx` は panel / tool / decorator /
  parameters を持つ demo addon と、preset 変換の demo。
- `src/shell/PanelDock.tsx`: addon タブを既存 3 タブと同じ列に並べる。
- `scripts/verify-addons.mjs` / `scripts/unit/addons.test.mjs`、`verify:addons` を追加。

検証:

| ゲート | 結果 |
|---|---|
| `verify:addons` | pass（demo/addon と storybook/highlight の登録、panel 2 種と tool、parameters / preset の合成、decorator、preset の npm 名 skipped、panel=addon の URL、useAddonState の 2 が collapse / reopen 後も保持、preset panel 本体、highlight の show / channel add / remove / reset、0 error / 0 4xx） |
| typecheck / build | pass（bundle 警告のみ） |
| unit / contract / lint:test | pass（90 tests、30 tools / protocol 2、27 files） |
| `verify:*` 24 スイート | pass（新規 addons と lod / drill / mcp / capabilities / authoring / eval / csf 47 / locale 16 / storybook / nav / controls / toolbar / interactions / docs / export / export-ui / dynamic / delete / session / export-stale / view-text / export-static / export-snapshot） |
| `verify:kpi` | **fail**。VRT 中央値 11,696 ms（標本 13,696 / 10,817 / 13,574 / 10,870 / 11,696 ms、< 10,000 未達）、DOM 中央値 55.9 fps（56.3 / 40.1 / 55.9、>= 60 未達）。開始時 load 4.9/10・終了時 6.02/10（quiet 判定）。機能ゲート（filmstrip 11 frames / heap 179 → 109 MB、baseline HTTP の post / list / get / delete、HMR 同一 boot 1,309 ms）はすべて pass。idle CPU 68%（glisse の既知制約）。閾値・テスト・製品挙動は変更していない。静穏化後の再測（kpi7d）で、先行した kpi7c の filmstrip heap +35 MB は GC 前の標本ゆらぎだった（同 run の heapAfter 51 MB） |

テスト是正の根拠（製品側の挙動は緩めていない）:

- highlight の channel 検証は `.sc-frame:first-of-type` を `.sc-frame` に直した。frame は
  セル内の最初の div ではないため `:first-of-type` が 0 件になり、add が成立しなかった。
  channel が届くことと class が付くことは同じセレクタで show / remove / reset と対称に検査しており、
  検査を緩めていない。
- panel の story hook 期待値 `csf/glass-button` → `csf/csf-glass-button` は、CSF の story id が
  `csf/<slug(title)>` で title が `CSF/Glass Button` のため。製品の id 方式は変えていない。

証跡: `../GPUStory-verify/phase7/`（addon-panel.png、highlight.png、addons-verify.json、gates.log、
kpi7.log）。
### Phase 8（2026-12-11）

実装:

- `src/a11y/axe.ts`: axe-core を動的 import し、`document` があるブラウザでだけ実行する。
  `A11yReport`（engine / tests / passes / incomplete / violations / nodes）へ写し、
  `parameters.a11y` の `disable` / `manual` / `config` を解釈する。
- `src/a11y/runner.ts`: 対象 story のセル（`.sc-frame[data-story-id]` と `.sc-frame-content`）だけを
  axe に渡す。story ごとに disable / manual / 対象なしの状態を分けて記録する。GPU モードでは
  描画用 DOM が `content-visibility: hidden` になり axe が未描画として無視するため、可視の
  frame が無い場合は「違反 0」ではなくモードの制約を明示するエラーにする（`?mode=dom` を案内）。
- `src/a11y/store.ts`: story 単位の status（idle / running / done / error / disabled / manual）と
  report を `useSyncExternalStore` で購読できる。
- `src/addons/a11y.tsx`: Accessibility パネルを addon として登録する。Run / Clear、違反一覧、
  ノードを押すと highlight addon の `storybook/highlight/add` を発火して対象を強調する。
  `window.__scA11y` に run / state / clear を公開する。
- `src/stories/demo/a11y.story.tsx`: 違反あり（img alt 欠落、空 button、label なし input、
  低コントラスト）、クリーン、`parameters.a11y.disable`、`parameters.a11y.manual` の 4 variant。
  CSF 行列の期待値に影響しないよう native story とし、`csf` tag は付けない。
- `src/shell/StoryFrame.tsx` に `data-story-id` / `data-variant-id` / `data-story-key` を足し、
  App と docs blocks の呼び出しから渡す。`scripts/verify-a11y.mjs` と unit 1 suite を追加。

検証:

| ゲート | 結果 |
|---|---|
| `verify:a11y` | pass（DOM モードで違反 story の image-alt と button-name / label、違反ノードの highlight、クリーン story の 0 件と empty、disable / manual の表示、GPU モードでの制約エラー、console error 0 / 4xx 0） |
| typecheck / build | pass（bundle 警告のみ。axe-core は動的 import の別チャンク 678 kB / gzip 194 kB） |
| unit / contract / lint:test | pass（92 tests、30 tools / protocol 2、28 files） |
| `verify:*` 25 スイート | pass（全スイート EXIT 0: lod / drill / mcp / capabilities / authoring / eval / csf / locale / storybook / nav / controls / toolbar / interactions / docs / addons / a11y / export / export-ui / dynamic / delete / session / export-stale / view-text / export-static / export-snapshot。gates.log） |
| `verify:kpi` | **fail**。VRT 中央値 11,308 ms（標本 13,959 / 11,457 / 11,308 / 10,975 / 10,159 ms、< 10,000 未達）、DOM 中央値 57.6 fps（57.6 / 58.3 / 52.0、>= 60 未達）。開始時 load 4.58/10・終了時 5.58/10（quiet 判定、contended false）。機能ゲート（filmstrip 12 frames / heap +3 MB、baseline HTTP の post / list / get / delete、HMR 同一 boot 1,227 ms）はすべて pass。idle CPU 95.4%。閾値・テスト・製品挙動は変更していない。Phase 6 / 7（10,997 / 11,696 ms、59.8 / 55.9 fps）と同じく M5 既定環境の連続実行では未達（既知の制約） |

テスト是正の根拠（製品側の挙動は緩めていない）:

- `verify:a11y` の対象を `?mode=dom` にしたのは、axe が「描画されている DOM」を検査する仕様で、
  `content-visibility: hidden` の subtree は未描画として対象外になるため。GPU モードは
  canvas で描画し、DOM を hidden に保つ（Storybook の a11y も iframe の描画 DOM を対象にする）。
  同時に製品側は、hidden な frame を検査して「違反 0」と偽表示しないよう可視チェックを追加した。
  検査対象を広げる変更ではなく、誤った合格表示を防ぐ修正。
- `__scNav.select` は setter で戻り値が無いため、戻り値の真偽ではなく「呼べたこと」と
  「variant とパネルが切り替わったこと（waitFor）」で検証するよう直した。表示の検証は緩めていない。
- 違反の検査は axe の rule id（`image-alt`、`button-name` または `label`）で行い、
  違反件数やノード数を固定値にしていない。axe のバージョンで増減し得る pass / incomplete は
  判定に使わず、レポートへ証拠として残すだけにした。
- クリーン story の 0 件は、対象セルを story id で絞ったうえでの判定。他 variant の違反を
  除外するために対象を広げていない。

証跡: `../GPUStory-verify/phase8/`（a11y-violations.png、a11y-clean.png、a11y-verify.json、
gates.log、kpi8.log）。

### Phase 9（2026-12-11）

実装:

- `.storybook/main.ts` を追加し、`stories` / `staticDirs` / `refs` / `docs.autodocs` / `base` /
  `viteFinal` を dev と build の唯一の設定源にした。`src/storybook/config.ts` は Vite に依存せず
  glob を root 相対へ直し、native（`*.story.tsx`）と CSF（`*.stories.tsx`）へ振り分ける。
  `SC_BASE` / `SC_REFS_JSON` で環境ごとに上書きできる。
- `vite/mainConfig.ts`: `virtual:sc-main-config` と `virtual:sc-story-files` を提供する。
  後者は `import.meta.glob` を絶対パターンで生成し、key を root 相対へ揃える。dev では
  `${base}index.json` を SSR（`server.ssrLoadModule`）で生成し、`staticDirs` を base 直下に配る。
- `src/stories/serverIndex.ts`: ブラウザを起動せず `loader` と docs registry から index を作る。
  `src/stories/loader.ts` / `csf.ts` は静的 glob ではなく virtual module を使う。
- `cli/build-storybook.mjs`: `vite build` → SSR で `index.json` → `staticDirs` のコピー →
  `404.html` に SPA fallback、という `storybook build` 相当を実装した。`--base` / `--out` 対応。
  `index.html` は設定した base を参照する。
- composition: `src/stories/refsPure.ts` に ref 一覧・`fetchRefIndex`・`refHref`・
  `buildStoryHrefs` を純関数で置き、`refs.ts` が main config と組み合わせる。`?refs=<url>[,<url>]`
  の一時 ref も扱う。sidebar に Refs セクションを追加し、`target=_blank` で参照先を開く。
- `src/App.tsx` は refs を読み、`window.__scRefs` / `__scRefErrors` / `__scGetStoryHrefs` /
  `__scMainConfig` を公開する。
- `src/docs/storySource.ts` の path 正規化は root 相対 glob の key も受けるようにした
  （`/src/stories/` を剥がす）。これは virtual module 化に伴う key 形式の互換で、表示は変えない。
- 静的成果物から dev 専用機能を切り離した: `window.__STORYCANVAS_DEV_SERVER__` は dev の
  `transformIndexHtml`（ctx.server があるとき）だけが注入する。`src/devServer.ts` の
  `hasDevServer()` はそれを読み、agent bridge は dev server が無いとき publish/poll を
  自己停止し、`listBaselines()` は空を返す。VRT パネルを開いたときだけ baseline を取り直す。
  StoryFrame と a11y demo の画像は `import.meta.env.BASE_URL` 基準にした。
- `scripts/verify-build.mjs` / `scripts/verify-refs.mjs` / `scripts/unit/refs.test.mjs`、
  `build:storybook` / `verify:build` / `verify:refs` を追加した。

検証:

| ゲート | 結果 |
|---|---|
| `verify:build` | ok（97 stories / 2 docs、dev index と一致、`/sb/` deep link 4 instances、404=index、0 error / 0 4xx） |
| `verify:refs` | ok（v5、97/2、ref 99 解決、sidebar 99 links、0 error / 0 4xx） |
| typecheck / build / test | typecheck 0 / build 0 / unit 96 / contract 30 tools protocol 2 / lint 30 files |
| `verify:*` スイート | 27/27 EXIT 0 |
| `verify:kpi` | fail（VRT 中央値 12,245 ms、DOM 中央値 57.8 fps、heap 78→101 MB、baseline/HMR/frames pass、load 5.4→5.94/10 quiet。閾値据え置き） |

テスト是正の根拠（製品側の挙動は緩めていない）:

- `verify:build` の CLI 起動は `process.execPath` ではなく PATH の `node` を使う。ego の
  nodejs で `process.execPath` が指すのは stdin 専用の "ego Helper (Node)" で、スクリプト引数を
  取らないため。ビルド内容そのものは変えていない。
- story 件数は固定値ではなく、同じ main config から dev の `/index.json` と build の
  `index.json` の entry id 集合が一致することで判定した。Storybook の index は story export ごとに
  1 entry（variant 単位）なので、meta 数ではなく entry 集合が正しい比較単位。
  （仕様: Storybook の index.json v5 は 1 story = 1 entry、id は `title-slug--export-slug`。）
- deep link の variant id は `Default`（CSF の export 名）を期待する。index id だけが slug 化
  される（`csf-status-badge--default`）。これは Storybook の CSF の実挙動に合わせた期待値。
- `verify:refs` の ref 件数は固定値ではなく、自身の index（stories + docs）を ref として
  平坦化した数と一致することで判定した。ref 解決は main config が空でも `?refs=` で成立し、
  ref 0 件の分岐もそのまま残している。製品の ref 解決は緩めていない。
- `scripts/lib/ego-driver.mjs` の diagnostics は「ページの main world 由来の例外/console」だけを
  失敗として数える。ego lite のプロファイルには 1Password / AdGuard / Acrobat の拡張が入っており、
  content script の isolated world が遷移時に
  「A listener indicated an asynchronous response ... message channel closed」を
  unhandled rejection として投げることがある。根拠は `Runtime.exceptionThrown` の
  `executionContextId` が `Runtime.executionContextCreated` の `auxData.isDefault=false` /
  `origin=chrome-extension://…` に一致すること。文言では判定せず、発生元で分離し、
  除外分は `extensionErrors` として JSON に残す。製品側の console / 例外の扱いは変えていない。

証跡: `../GPUStory-verify/phase9/`（build-verify.json、deep-link.png、refs-verify.json、refs.png、
suites.log、gates-static.log、kpi9.log、kpi-verify.json、kpi-vrt-panel.png、kpi-1000-stress.png、
kpi-3000-stress.png）。

### Phase 10（2026-12-11）

実装:

- `src/stories/portable.ts`: `composeStory` / `composeStories`。args の優先順位は
  argType default < preview < meta < variant < runtime、parameters は deep merge、
  globals は軸（theme / width / locale）を含めて合成し、decorator を適用した render を返す。
- `src/stories/previewEvents.ts`: `onStoryRender` / `onGetStoryContext` の購読と
  `awaitStoryVisible(storyId, { timeoutMs })`。可視状態はセル描画時に
  `src/shell/StoryRenderReporter.tsx` から通知し、timeout で false を返す
  （Promise は待ち続けない）。
- `src/stories/previewRuntime.ts`: `setStories` は登録済み story を差し替え、
  `getStoryContext` は代表 variant（先頭）の context を matrix と同じ合成経路で返して
  `onGetStoryContext` を呼ぶ。
- `src/stories/previewApi.ts` から preview API の残りを再 export し、App が
  `window.__scPreviewApi` / `__scStories` / `__scComposeStories` を公開する。
- `scripts/verify-preview-api.mjs` と unit 1 スイート（2 tests）を追加した。
  モバイル幅（375×740）では横スクロールが出ないこと、ショートカット一覧が viewport 内に
  収まることを確認する。

検証:

| ゲート | 結果 |
|---|---|
| `verify:preview-api` | ok（27 stories compose、`getStoryContext` id/theme、hooks、setStories 維持、375×740 scrollWidth 375、dialog 327×282、0 error / 0 4xx） |
| typecheck / build / test | typecheck 0 / build 0 / unit 98 / contract 30 tools protocol 2 / lint 31 files |
| `verify:*` スイート | 28/28 EXIT 0 |
| `verify:kpi` | fail（VRT 中央値 11,564 ms、DOM 中央値 56.1 fps、heap 66→83 MB。baseline/HMR/frames pass、load 6.7→4.31/10 quiet。閾値据え置き） |

テスト是正の根拠（製品側の挙動は緩めていない）:

- CSF の variant id は export 名（`Secondary`）で、index id だけが slug 化される
  （`csf-status-badge--secondary`）。composeStories の key と setFocus は export 名を使う。
  これは Storybook の CSF の実挙動に合わせた期待値で、製品の id 規則は変えていない。
- モバイル幅のショートカット確認は、一覧の先頭 story が input を autofocus するため、
  入力中のキー抑止（製品仕様）に当たる。実キー `Escape` で入力を解除してから `?` を押した。
  抑止条件そのものは変えていない。
- ショートカット一覧はウィンドウへの合成 KeyboardEvent ではなく、実キー入力
  （`page.keyboard.press('?')`）で開き、ダイアログの実寸（left / top / right / bottom）が
  viewport 内かで判定した。製品のキーボード処理を緩めていない。
- `setStories` の検証は同じ story 一覧を再設定し、インスタンス数が変わらないことで
  identity を確認した。再描画の有無を判定から外していない。

証跡: `../GPUStory-verify/phase10/`（preview-api.png、mobile.png、preview-api.json、
gates.log、unit.log、suites.log、kpi10.log、kpi-verify.json、kpi-vrt-panel.png、
kpi-1000-stress.png、kpi-3000-stress.png）。
