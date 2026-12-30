# StoryCanvas 開発履歴（日本語）

これは過去の実装・測定記録です。現行の手順は [README](../README.md)、制約は [limitations](limitations.md) を参照してください。履歴内の API 設定や旧ブラウザ手順は、現在の MCP 検証の前提ではありません。

全コンポーネント・全状態を1枚の無限キャンバスに並べ、そのまま操作し、ローカルでビジュアル差分検証できる UI カタログ。[gpucanvas](https://github.com/berkantay/gpucanvas)（WebGPU + Chrome の HTML-in-Canvas）上に、テーマ × 状態 × 画面幅 × ロケールのマトリクスを自動展開する。

Phase 10（プラグイン API / AI 連動 / 注釈 UI / PR コメント同期）まで実装済み。企画書「次世代Storybook（StoryCanvas）」に基づく。

## 起動

```sh
npm install
npm run dev      # http://localhost:5174
npm run mcp      # MCP stdio サーバー（dev サーバー + タブが必要）
```

GPU パスは Chrome 157 以降（デスクトップ）で既定動作。非対応ブラウザでは DOM フォールバックに自動切替（表示上限 300 件＋検索・タグで絞り込み）。

## URL パラメータ

| param | 意味 |
|---|---|
| `mode=gpu\|dom\|auto` | 描画バックエンド強制（既定 auto） |
| `n=1000` | 合成ストレスストーリーを足して総インスタンス数を水増し（KPI 計測用） |
| `tags=glisse,stress` | タグ AND フィルタ |
| `q=button` | 検索 |
| `cap=300` | DOM モードの表示上限 |
| `animated=1` | アニメーション variant（Spinner / indeterminate / Skeleton）を含める |
| `bench=1` | マウント完了後に 30 秒カメラツアーの fps 計測を自動実行 |
| `vrt=100` | マウント完了後に 100 件のビジュアル差分検証を自動実行 |
| `lod=1` | LOD ゲートを有効化（既定 off） |
| `lodp=1` | LOD を snapshot プレースホルダ方式に切替（既定は合成プレースホルダ） |
| `lodr=0.5` | snapshot キャプチャの scale（spike 用） |
| `lodc=1` | snapshot キャプチャを直列化（spike 用） |
| `edit=1` | 編集モードを ON（セル枠・セル内容の drag / resize。既定 off） |
| `snap=0` | 編集モードのスナップを OFF（既定 ON。編集モード時のみ有効） |

キーボード: `/` 検索フォーカス、`f` 全体フィット、`e` 編集モード切替、`s` 編集モードのスナップ ON/OFF、`Esc` 選択解除 → フィルタクリア（編集モード中はエディタの Esc 階層: 内容 → セル → 解除）。

## 構成

- `src/canvas/` — gpucanvas への import をここに封じ込めるアダプタ層（v0.7 の API 変動対策）。カメラ補間・snapshotFallback（SnapDOM）・EditorBridge（inspect / edit の切替、marquee）・edits（path 差分・クランプ・localStorage 永続化）
- `src/stories/` — 独自軽量ストーリー形式（`defineStory`）・CSF アダプタ（`csf.ts`、`*.stories.tsx`）・JSON 仕様の生成 story（`specSource.ts` / `specRender.tsx`、`generated/*.story.json`）・glob ローダー（HMR 自己 accept）・合成ストレス生成・ノード内ポータル（`StoryPortal.tsx`）
- `src/components/toplayer.tsx` — セル内トップレイヤー部品（`CellDialog` / `CellSheet` / `CellPopover`、バックドロップ含む）
- `src/matrix/` — 直積展開（variant × theme × width × locale）・宣言寸法による決定論的グリッド・フィルタ
- `src/shell/` — Toolbar / StatusBar / EmptyState / 計測パネル / MarksPanel / StoryFrame（`data-theme` + `.dark` + `isolation:isolate` + マーク済み backdrop）
- `src/agent/bridge.ts` — `createAgentView` の view 公開（debounce 800ms）・MCP リクエストのポーリング（500ms）・`createMarks` の描画と注釈の追加 / 削除 / resolved 切替
- `src/plugins/` — プラグイン API（`types.ts` の `StorycanvasPlugin` / `PluginContext` / `PluginActions`、`registry.ts`、`builtin.tsx` の内蔵 7 プラグイン、`external/*.plugin.tsx` の自動収集）
- `src/ai/` — AI パネル（`panel.tsx`）・OpenAI 互換クライアント・追加インスタンスの永続化。ツール定義とチャットループは `src/core/` 側にある
- `src/core/` — ツール定義とハンドラの単一ソース（`tools.ts` の 28 定義 + `mark` 別名）・プロトコル版（`protocol.ts`）・共有チャットループ（`chat.ts`）・モック応答（`mock.ts`）。ブラウザ / MCP / CLI が同じ定義を読む
- `src/scaffold/` — story / variant / component の仕様検証とテンプレート生成（`spec.ts` / `render.ts`。TSX は静的 JSX のみ）
- `vite/` — `storycanvasPlugin()`（baseline + agent + ai + workspace の合成）、`/__storycanvas/agent/*` と `/__storycanvas/ai/*` ミドルウェア、`vite/workspace.ts` の作成・書き込み・eval API、`vite/flags.ts` の opt-in 旗、`vite/write-guard.ts` のパス検証と原子的書き込み、`.vrt` / `.agent` / `.marks` の永続化
- `mcp/server.mjs` — stdio MCP サーバー（`src/core` を読む薄いラッパー、30 specs）。`mcp/runtime.mjs` が Node 側アダプタ、`mcp/node-version.mjs` が Node 22.18 未満を弾く
- `cli/storycanvas.mjs` — 同じコアを叩く CLI（`storycanvas` / `storycanvas-mcp` の bin 2 つ）
- `claude-plugin/` — Claude Code プラグイン（`.claude-plugin/plugin.json` / `.mcp.json` / `commands/*.md` / 起動口）
- `storycanvas/` — Qoder プラグイン（`.qoder-plugin/plugin.json` / `.mcp.json` / `skills/storycanvas/SKILL.md` / 起動口）。ディレクトリ名は manifest の `name` に揃えている
- `src/measure/` — bench（rAF delta fps）・vrt（snapshot→diffImages）・hmr モニタ・レポート
- `src/components/ui/` — shadcn/ui コピー6種（card / input / badge / alert / checkbox / skeleton）
- `src/export/` — コンポーネント書き出し（`capture.ts` の DOM → ExportModel、`registry.ts` の形式レジストリ、`adapters/` の 10 形式、`listExportFormats()` / `generateExport()`、`window.__scExport` の `build` / `registerProvider`）
- `scripts/` — ego lite 経由の検証スクリプト（共通ドライバ `lib/ego-driver.mjs`、起動ラッパー `run-ego.mjs`、一時サーバー `lib/verify-server.mjs`、各 `verify-*.mjs` / `spike-lod2.mjs`）と Node 単体テスト（`unit/`）

ストーリーは `src/stories/**/*.story.tsx`（ネイティブの `meta`）、`src/stories/**/*.stories.tsx`（CSF）、`src/stories/generated/*.story.json`（MCP / CLI が生成する JSON 仕様）を自動収集する。CSF の対応範囲は Phase 4、生成 story は Phase 13 を参照。

## 検証

主経路は **ego lite**（`/Applications/ego lite.app` と CLI `ego-browser`）。macOS では ego lite アプリを導入し、`ego-browser` を PATH に通す（初回に `ego-browser skill` で利用ガイドを確認）。`npm run dev`（5174）を起動した状態で `ego-browser nodejs` にスクリプトを渡す。

```sh
ego-browser nodejs <<'EOF'
const task = await taskSpace("GPUStory verification");
const page = (await task.pages())[0];
await page.goto("http://localhost:5174/?mode=gpu&vrt=100&force=1");
await page.waitForFunction(() => typeof window.__scMountMs === "number", undefined, { timeout: 180000 });
await page.waitForFunction(() => !!window.storycanvasVrt, undefined, { timeout: 180000 });
console.log(await page.evaluate(() => window.storycanvasVrt));
await task.finish({ keep: [] });
EOF
```

- ロケール軸: `?mode=gpu&tags=locale&force=1` → `window.__scLayout` と `.sc-frame-content` を `page.evaluate()` で検査
- トップレイヤー: `?mode=gpu&tags=toplayer&force=1` → `[data-toplayer]` / `[data-toplayer-panel]` の `getElementRect`（寸法・重なり）と `canvas.snapshot` の画素サンプル／差分（描画証明）を検査
- VRT 100: `?mode=gpu&vrt=100&force=1` → `window.storycanvasVrt`
- DOM 300: `?mode=dom&n=300&bench=1` → `window.storycanvasBench`
- 編集モード: `?q=demo/locale&mode=gpu&edit=1&force=1`（DOM は `&mode=dom`）
  - セル枠の選択・移動: セル中心を `page.mouse.click` → ドラッグ。セルの world rect（`__scNodeRects` / `getNodeRect`）の変化を検査
  - 内容へのドリル: 選択済みセルを再クリック（450ms 以内の同要素 2 回、または Enter）。旧手順の CDP `clickCount: 2` は不要
  - 内容の移動・リサイズ: `.sc-frame-content` 内の要素をドラッグ、se ハンドルで resize。`window.__scEdits` と inline `style.translate` を検査
  - 複数選択: 空白から `page.mouse` でマーキードラッグ → `__scNodeRects` に複数キーが出ることを検査
  - 保持・リセット: `localStorage['storycanvas.edits.v2']` → `page.reload()` 後に再適用 → Toolbar「Reset」（2 段階確認）
  - 参考: 旧手順の `page.mouse.click` 2 回呼び出しはブラウザ dblclick にならない（Phase 7 実測）。Phase 8 の再クリックはアプリが合成 dblclick を dispatch するため成立する
- Phase 10: `?mode=gpu&edit=1&force=1` でプラグイン API / 注釈 UI / MCP / AI を検査（ハーネスは `../GPUStory-verify/phase11/harness-phase11.js`、成果物は同ディレクトリの `phase11.json` / `run.log`）
  - プラグイン: `window.StoryCanvas.version` / `listPlugins()`、`registerPlugin()` → Toolbar にボタンが出る → `unregisterPlugin()` で消える、`external/*.plugin.tsx` のパネルが `ctx` の値を描画する
  - 注釈: Marks パネルの追加 / resolved / 削除が `__scMarks`（ページ）・`GET /__storycanvas/agent/marks`（dev サーバー）・`.marks/marks.json`（ファイル）の 3 つで同じ id・同じ件数になる
  - MCP: `tools/list` の件数、`mark` / `resolve` / `unmark` の 3 ストア一致、`pr_comment` の dryRun / 失敗時（下書き返却）・URL 解析
  - AI 操作: `/__storycanvas/ai/status` が `{configured:false, mock:true}` のときモック経路で操作ツールが実行される（「このセルを中央に」「右に 120 動かして」「このセルにフォーカスして」「ダークテーマで 3 増やして」「注釈「…」を付けて」「〜を検索して」「タグ … でフィルタして」「フィルタを解除して」「現在の状態は？」）。「story を生成して」はツールを呼ばず案内だけを返す
- コンソール error・例外・HTTP 4xx は CDP（`Runtime.consoleAPICalled` / `Runtime.exceptionThrown` / `Network.responseReceived`）で収集し 0 件を確認

検証スクリプトは同じ ego lite 機構を共通ドライバ（`scripts/lib/ego-driver.mjs`）で包み、`scripts/run-ego.mjs` から実行する。Chrome / puppeteer は起動しない。`puppeteer-core` は devDependencies から削除し、puppeteer 前提だった `verify-kpi2` / `verify-kpi3` / `verify-phase2` / `verify-vrt-parallel` は `verify-kpi.mjs` に統合して削除した。`scripts/` に残る puppeteer の記述は「使用しない」旨のコメントと履歴のみ。

```sh
npm run verify:kpi      # = node scripts/run-ego.mjs scripts/verify-kpi.mjs
npm run verify:csf
npm run verify:locale
npm run verify:drill
npm run verify:mcp
npm run verify:lod
npm run verify:export   # Node のみ（ブラウザ不要）
npm run verify:export-ui
npm run verify:export-snapshot
npm run verify:export-stale
npm run verify:view-text
```

| スクリプト | 検証内容 |
|---|---|
| `scripts/verify-kpi.mjs` | VRT 100（warmup 1 + 5 標本の中央値、<10 s）/ DOM 300 x3（≥60 fps）/ stress 1000・3000 / HMR（story 編集→復元、bootId 不変）/ mixed 1000 / idle 264・idle CPU 10 s / filmstrip（実ポインタ 6 クリック・heap）/ baseline HTTP roundtrip。実行前 load がコア数の 70% 超なら性能ゲートは inconclusive、機能ゲートは常に判定 |
| `scripts/verify-csf.mjs` | CSF 収集 40 インスタンス（button 16 / status-badge 16 / locale-banner 8）、decorators・storyName・excludeStories、console / 4xx 0 件 |
| `scripts/verify-locale.mjs` | locale フィルタ 16 セル・ja/en 8/8・ラベル接尾辞・コピー文言・button 44 件 |
| `scripts/verify-drill.mjs` | 実ポインタのダブルクリックで drill（depth 2）・Esc で解除（depth 0）・ラベル取得 |
| `scripts/verify-agent-mcp.mjs` | MCP `tools/list` と `mcpToolSpecs()` の一致、view / find / capture（PNG）/ mark 追加→再読込復元→unmark、view 更新 |
| `scripts/spike-lod2.mjs` | `?lod=1` の 3 回計測（capture 完了・placeholder・idle CPU ≤40）と `?lod=0` |
| `scripts/verify-export.mjs` | 10 形式の生成 + 構文検証（esbuild / Vue SFC / svelte / Astro / Angular / parse5 / RN / Exact）。レポートを `--out`（既定 `$TMPDIR/storycanvas-export-verify`）に保存 |
| `scripts/verify-export-ui.mjs` | Export パネルを実ポインタで開き、10 形式の順序・既定 React・各形式の生成タブと拡張子・保存ボタンを確認 |
| `scripts/verify-export-snapshot.mjs` | live export の snapshot 保存、ページを閉じた後の server static 全形式、snapshot と live ツリーの一致、明示 static の snapshot 優先、ソース/CSS 変更での無効化と復元、容量上限 413 |
| `scripts/verify-export-stale.mjs` | 開いたページで 10 回 live、pagehide 直後に page:null と 1.5 秒以内の server 倒し、heartbeat 停止から 10 秒で TTL 切れと pageStale 診断 |
| `scripts/verify-view-text.mjs` | 深い story 内側の日本語 sentinel が view / find に出る、その id で mark 追加、targetKey / targetPath 保存と reload 後の復元 |

`run-ego.mjs` は `ego-browser nodejs` に `run(ego)` ラッパーを渡し、最後の `EGO_RESULT {"ok":...}` 行で exit code を決める。ドライバは TaskSpace 名 `storycanvas verify` を再利用し（agent 所有なら継続、ユーザー所有なら時刻付きの別名で作成）、新しい Chrome ウィンドウや別プロファイルは開かない。

補足: agent bridge は dev サーバーごとに 1 ページだけ接続する。複数の ego ページが 5174 に接続していると `/__storycanvas/agent/requests` を先に読んだページが要求を持ち去るため、mark 同期の検証が不安定になる（`verify:mcp` 実行前に他の agent 所有 TaskSpace を `finish` する）。

### 検証結果（2026-12-10・ego lite）

ドライバが `Emulation.setDeviceMetricsOverride` で 1600×900 / DPR1 に正規化した状態の実測（`../GPUStory-verify/kpi-verify.json` ほか）。全ゲート合格。

| 検証 | 実測 | 判定 |
|---|---|---|
| VRT 100 x3 | 10,973 / 7,967 / 9,290 ms（中央値 9,290、changed 100/100） | 合格（<10 s） |
| DOM 300 x3 | 61.8 / 63.1 / 51.2 fps（中央値 61.8） | 合格（≥60） |
| GPU stress 1,000 x3 | 119.2 / 119.9 / 119.7 fps（p95 9 ms、mount 0.7–1.1 s） | 合格 |
| GPU stress 3,000 x3 | 114.7 / 114.5 / 113.4 fps（p95 9 ms、mount 6.2–6.6 s） | 合格 |
| HMR（Button ラベル編集→復元） | 265 ms で反映、bootId 不変、353 ノード | 合格 |
| filmstrip（実ポインタ 6 クリック） | 11 フレーム、heap 128→117→129 MB | 合格 |
| mixed 1,000 | 1,022 ノードで応答、pending 0（idle のため frames 増分 0） | 合格 |
| idle 264 相当 | 353 ノード、rasterized 0 / heap 95 MB、idle CPU 85.3% | 記録（glisse の既知制約） |
| baseline HTTP roundtrip | POST 200 / list 一致 / GET 200 image/png / DELETE 200 / 消滅 | 合格 |
| CSF / locale / drill / MCP / LOD | 40 インスタンス / 16 セル・44 件 / depth 2→0 / 9 フラグ true / placeholder 332・CPU 10.2% | 合格 |
| Export（10 形式 + UI） | 実パーサ込み 10/10、UI でも 10 形式・既定 React・全形式生成・エラー 0 | 合格 |

同日の再実行では、ホスト負荷が高い状態（load average 5.4–7.0、WindowServer が CPU の約 60%）で VRT 中央値 11.5 s・DOM 中央値 59.8 fps となり、VRT/DOM の 2 ゲートだけが閾値外になった。stress 3000 の途中で ego の TaskSpace が消失して中断した例もある。コードは変えていないため、KPI は負荷の低い状態で実行し、判定は同一セッション内の複数回の中央値で行う。

Phase 16 で KPI の方法を「warmup 1 + 計測 5 標本の中央値」に変え、実行前の load average がコア数の 70% を超える場合は性能ゲートを `inconclusive`（合格にしない）とした。最新の実測と環境条件は Phase 16 を参照。

## 実測値（2026-12-04・履歴）

以下は当時の puppeteer-core + 実 Chrome による記録（比較用に残す）。現行の検証は ego lite 経由で、同じ項目を `npm run verify:kpi` が計測する。

環境: 実 Chrome 158（puppeteer-core 接続）/ M-series Mac / ウィンドウ 1600×900 / DPR 1 / 120Hz display。証拠: `../GPUStory-verify/`（`kpi-run.log`, `kpi2.json`, `kpi2-run.log`, スクリーンショット群）。

| 条件 | avg fps | p95 frame | jank >20ms | mount | 判定 |
|---|---|---|---|---|---|
| GPU / stress 1,000（3 run + 1） | 111.2 / 110.7 / 108.8 / 120 | 9.1–9.3 ms | 0–1.5% | 645 ms（memo 化後） | **合格**（≥60） |
| GPU / stress 3,000（2 run + 1） | 87.7 / 91.6 / 100.4 | 9.3–16.7 ms | 1.3–2.5% | 5.8 s（memo 化後） | **合格**（安定性に注記あり） |
| GPU / mixed 1,000（glisse 192 + stress） | — | — | — | 90 s 以内に完了せず | **計測不能**（下記制約） |
| DOM / 300 | 64.7 | 33.3 ms | 16.4% | 1.1 s | フォールバック参考値 |

| 検証 | 結果 | 判定 |
|---|---|---|
| VRT 100 件（GPU, theme 反転） | total 8,973 ms（baseline 4,090 / after 4,627 / diff 200）、changed 100/100 | **合格**（<10 s） |
| VRT 20 件（DOM, SnapDOM） | 1,238 ms | 参考値 |
| HMR（story 編集、264 ノード） | 130 ms で反映・bootId 不変・ノード数不変・longtask 64/195/94 ms | **合格**（フルリロードなし） |
| アイドル（264 ノード） | rasterizedLastFrame 0 / rasterCalls 0 / heap 146 MB | 静穏 |

注記:
- stress 3,000 は memo 化前の実行で 3 run 目にレンダラークラッシュ 1 回、memo 化後の実行で bench 終了時 `stats.nodes=0`・heap 急減（139→72 MB）を 1 回観測。3,000 規模は数値上合格だが安定性に課題が残る
- mount は当初 O(n²)（flushSync 毎に全ツリー再レンダー）だったため `NodeView` を memo 化して修正（1,000: 10.0 s→0.65 s、3,000: 146 s→5.8 s）
- 旧 ego-browser 環境では rAF が uncapped（fps 289 等）になる事象を観測したため当時はスクリーンショット取得のみに使用。2026-12-07 の ego lite では DOM 300 bench が中央値 68.4 fps で puppeteer 実測（64.7–65.7）と同水準だったため、同日から検証の主経路を ego lite に切替えた（→ 検証節）
- 公開ベンチ（gpucanvas 5,000 画面 117 fps）は軽量スクリーン構成。本実測の stress は native コントロール合成パネル、mixed は glisse 実コンポーネントを含む

## Phase 2（2026-12-04）

インスペクタ（Shift+クリック・コンポーネント連鎖・寸法・drill・Esc）、VRT ベースライン永続化（`.vrt/` に PNG+meta、Vite ミドルウェア `/__storycanvas/baselines`、保存/比較/一覧/削除＋diff viewer）、filmstrip 録画・再生（scale 0.25 / max 30 / 500ms 間隔キャプチャ）を追加。

### glisse スケール対策の判定（spike-phase2.json）

| 変位 | idle main-thread CPU | overview 忠実度（changed%） | 判定 |
|---|---|---|---|
| (a) refraction-off のみ | 45–51% | 9.7% | 採用（既定対策） |
| (b) LOD のみ | 81–83%（capture ストーム） | 0.2–3% | 不採用 |
| (c) 両方 | 50–88%（capture ストーム） | 0–9.7% | 不採用 |

- **LOD ゲート（?lod=1）はオプトインの実験機能**: ズームアウト時にキャッシュ済み GPU snapshot の静的 img へ unmount 切替する設計だが、大規模時に `canvas.snapshot` の capture が完了せずストーム化（capturing 192 持続・cache 0）。上游修正待ち
- **既定対策 = `data-glisse-refraction="off"` の自動適用**（viewport 外または screenH < 60px、forceLive 中は除く）。アイドル CPU は Phase 1 の ~110% から ~45–51% へ低減。mixed 1,000（glisse 192 + stress 808）は応答可・マウント完走
- トレードオフ: overview では屈折（bend）が失われ、全 live・bend あり基準に対しピクセル差 9.7%（threshold 8）。frost / tint / rim は維持
- forceLive（bench / VRT / ベースライン比較 / 選択中 / 録画中 / animated / ?force=1）は常に live・refraction on で Phase 1 とピクセル意味論同一

### Phase 2 実測（実 Chrome 158 / 1600×900 / DPR1）

| 項目 | 実測 | 判定 |
|---|---|---|
| idle 264（refraction-off auto） | main-thread 47.4% / heap 32MB | Phase 1 比 ~57% 低減（目標 40% は未達・正直に記載） |
| mixed 1,000 GPU | マウント完走・responsive | 合格 |
| bench stress 1,000（forceLive） | 118.7 fps / p95 9.1ms | 合格（≥100 / ≤12ms） |
| VRT 100（forceLive、3run 中央値） | 2,910 / 3,609 / 4,289 ms → 中央値 3,609ms（changed 100/100） | **合格**（<10 s） |
| DOM 300 bench（3run 中央値） | 64.9 / 65.7 / 66.7 fps → 中央値 65.7fps（p95 33.3–33.4ms） | **合格**（≥60 fps） |
| ベースライン HTTP roundtrip | POST 200 / 一覧 true / GET 200 image/png / DELETE 200 / 削除確認 true（再実行） | **合格** |
| HMR | bootId 不変・ノード数不変（再実行） | **合格** |
| filmstrip | 実マウスクリック 6 回で frames=11（heap 増 -5MB、stop 後解放） | **合格**（≥2 帧、heap 増 <20MB） |
| ego UI V1/V2 | shift-click で key 解決（depth 1）・Esc クリア | 合格 |
| ego UI V4 | Film トグル → 録画 frames=6 → stop 後も保持 | 合格 |
| ego UI V5 | 保存 63 件（`.vrt/*.png+json`）→ 比較 count 100 / changed 0（同一状態比較）→ UI 一覧反映 | 合格 |
| ego UI V3/V6 | overview で refraction-off 264/264・近接で 254/264（screenH<60px と viewport 外のみ off）・overview でも shift-click 選択可 | 合格 |
| ego UI V7（?lod=1 実験） | capturing 264 持続・cache 0（capture ストーム再現） | 既知の上流制約（オプトインのため既定影響なし） |

### Phase 2.5: 残課題の処理結果（2026-12-04）

| 残課題 | 処理 | 実測 | 判定 |
|---|---|---|---|
| drill が depth 1・ラベル `DIV.` | HTML-in-Canvas は `click` のみ転送し `dblclick` が届かない → 450ms 以内の同一ターゲット 2 クリックを drill と解釈。App が drillPath スタックを保持し breadcrumb 表示 | depth 2 / drill `["Wi-Fi"]`（aria-label） | **合格** |
| LOD オプトインの capture ストーム | 既定を合成プレースホルダ（synthetic）へ変更: snapshot を呼ばず、glisse を unmount し <100px のスケルトン枠のみ描画。snapshot 方式は `?lodp=1` オプトイン（3s timeout + inView 限定 queue） | placeholder 264/264・capturing 0・cache 264 維持（10s 観測） | **合格** |
| idle CPU 47.4%（目標 40%） | `?lod=1` + synthetic で glisse 264 中 264 を unmount（JS ゼロ） | 3.6 / 4.5 / 4.5% → 中央値 **4.5%** | **合格** |

- 4.5% は LOD 有効時（overview はスケルトン近似）。LOD なしの既定は Phase 2 と同値（~47.4%）で、`?lod=1` は忠実度と CPU のトレードオフを選ぶオプトインのまま
- Esc はエディタのキャンセル（選択解除）が先に走るため、戻り順は 選択 → drill → 検索フィルタ
- snapshot プレースホルダ方式（`?lodp=1`）は timeout で storm は止まるが、大規模 overview でのキャッシュ定着は引き続き上流 `canvas.snapshot` の解決速度に依存

証拠: `../GPUStory-verify/phase3/`（spike-lod2.json / drill.json / w1-drill.png / w2-synthetic-overview-*.png / w2-alllive-overview.png）

## Phase 3（2026-12-04）: agent bridge / 注釈 / MCP サーバー

`createAgentView()` の view をページから dev サーバーへ公開し、MCP stdio サーバー経由でエージェントが canvas を読めるようにした。`createMarks()` による注釈は `.marks/marks.json` に永続化され、リロード後も復元される。

### MCP ツール（7 件）

Phase 3 時点の 7 件。Phase 10 で `resolve` と `pr_comment` を追加し、現行は 9 件（Phase 10 を参照）。

| tool | 入力 | 動作 |
|---|---|---|
| `view` | `rect?`, `depth?` | 現在の agent view（要素ツリー JSON）を返す |
| `find` | `query`, `limit?` | view を平坦化し tag/name/text/value の部分一致 |
| `capture` | `target`（要素 id or `"view"`）, `scale?` | 領域の PNG を image content で返す |
| `mark` | `kind`（pin/note/connect）, `target`, `to?`, `text?` | 注釈を追加し永続化 |
| `marks` | — | 未解決注釈の一覧 |
| `unmark` | `id` | 注釈を削除 |
| `export` | — | 未解決注釈を markdown で返す（レビュー依頼の下書き） |

### 登録例

```json
{
  "mcpServers": {
    "storycanvas": {
      "command": "npx",
      "args": ["storycanvas-mcp", "--base", "http://localhost:5174"]
    }
  }
}
```

dev 中は `node mcp/server.mjs --base http://localhost:5174`（`STORYCANVAS_URL` でも可）。dev サーバーとブラウザタブの両方が必要。

### 通信契約

- ページ → dev サーバー: `POST /__storycanvas/agent/view`（800ms debounce + layout/選択変化で再公開）
- MCP → ページ: `POST /__storycanvas/agent/requests` に enqueue → ページが 500ms 間隔で GET（`document.hidden` 中はスキップ）→ 実行 → `POST /__storycanvas/agent/results/:id`。MCP 側は ≤10s long-poll、リクエストは 5s で失効
- 注釈: `GET/POST/DELETE /__storycanvas/agent/marks`。id は `crypto.randomUUID()`、対象要素消失時は保存した世界座標 rect にフォールバック pin
- view は `depth: 3` + ストーリー名 `name` で 1,072 要素。capture は `toBlob` → base64

### 検証結果（実 Chrome + MCP SDK Client）

| 検証 | 結果 | 判定 |
|---|---|---|
| tools/list | 7 tools | **合格** |
| view 鮮度・規模 | 1,072 elements / 83ms | **合格**（≤5s） |
| find 部分一致 | "button" → 3 件（text / name） | **合格** |
| capture | view × scale 0.25 → 3,152×1,388 PNG（magic OK / 925KB） | **合格** |
| marks 永続化 | add → `__scMarks.count()`=1 / ファイル 1 → リロード 1 → unmark 0 | **合格** |
| 鮮度（実ユーザー操作） | `/` → "switch" 入力後 3s 内に view が変化 | **合格** |
| npm pack | 70 files / 1.2MB、`.vrt` / `.agent` / `.marks` 非含有 | **合格** |

### 回帰（Phase 2.5/3 後）

| 検証 | 実測（3run・クリーン実行） | 判定 |
|---|---|---|
| VRT 100（forceLive） | 5,580 / 5,449 / 4,849 ms → 中央値 5,449ms（changed 100/100） | **合格**（<10 s） |
| DOM 300 bench | 61.9 / 63.1 / 62.3 fps → 中央値 62.3fps（p95 33.4ms） | **合格**（≥60 fps） |
| filmstrip | 実クリック 6 回で frames=11（heap 171→161→176MB） | **合格** |
| ego UI V1–V7 | drill depth 2 / filmstrip 6 帧保持 / baseline 100 保存・比較 changed 0 / refractOff 264 / `?lod=1` placeholder 264・capturing 0 | **合格** |

- 「クリーン実行」= 他プロセスを動かさず KPI3 スクリプト 1 本だけを実行した計測。src / スクリプトは実行前に固定
- 同じ日に typecheck やスクリプト編集を並走させた実行では DOM が 45.7 / 56 / 62.5 fps（中央値 56.0）まで低下し、ゲート未達だった。計測条件の混入として `kpi3-combined.json` に残す（ゲート判定には使わない）
- DOM-only の隔離再測（63.3 / 65.0 / 65.0 fps）は診断用の補助データ

証拠: `../GPUStory-verify/phase3/`（kpi3.json / kpi3-clean-run.log / kpi3-combined.json / mcp-run.json / mcp-rerun.log / ui-run.log / w5-mark-pin.png / w5-mark-reload.png / w6-capture.png / pack.log）

### 制約

Phase 3 時点のもの。2 つ目と 3 つ目は Phase 10 で解消した（Phase 10 を参照）。

- MCP 単体では動かない（dev サーバー + タブが必要）。未接続時は `isError` 付きで明示
- ~~注釈 UI は持たない（MCP / ファイル経由の追加・削除のみ）。`resolved` フィールドは手動編集~~ → Phase 10 で Marks パネル（追加 / 削除 / resolved 切替）を実装
- ~~PR 自動投稿・npm 公開はしない（`export` markdown → 手動 gh、`npm pack` 可能な状態まで）~~ → Phase 10 で `pr_comment`（gh CLI 経由）を実装。npm 公開は引き続き行わない
- 注釈マークは VRT のキャプチャと重なり得るため、ベースライン比較の前後では `marks` が空であることを確認する

証拠: `../GPUStory-verify/phase3/`（mcp-run.json / w5-mark-pin.png / w5-mark-reload.png / w6-capture.png / pack.log / kpi3-run.log）

## Phase 4（2026-12-07）: CSF アダプタ

Storybook の CSF（Component Story Format）を読み込み、ネイティブ形式と並べてマトリクスに展開する。`src/stories/**/*.stories.tsx` を glob し、`src/stories/csf.ts` が `StoryMeta` へ変換する。Storybook 本体や型パッケージへの依存はない。

### 対応サブセット

| 機能 | 対応 | 備考 |
|---|---|---|
| CSF3（default export + named export オブジェクト） | 対応 | `title` / `component` / `args` / `render` / `decorators` / `tags` |
| CSF2（関数 export + 付与プロパティ） | 対応 | `.args` / `.storyName` / `.parameters` / `.decorators` / `.render` |
| args | 対応 | `meta.args` → story `args` の順で上書き |
| render の優先順位 | 対応 | story `render` → 関数 export → meta `render` → `component` |
| decorators | 対応 | meta → story の順に外側から適用。`(Story, context)` 形式 |
| includeStories / excludeStories | 対応 | `string[]` / `RegExp` |
| 寸法・軸の宣言 | 対応 | `parameters.storycanvas = { height, heightAt, widths, themes, backdrop }`。既定 height 180 / widths 375,768 / themes light,dark |
| argTypes・controls | 非対応 | 引数編集 UI は持たず、args の静的展開のみ |
| play / loaders / beforeRender | 非対応 | インタラクションテストは対象外 |
| globals | 対応 | `context.globals` に `theme` / `width` / `locale` を供給（locale は Phase 5 で追加） |

### 例

```tsx
// src/stories/csf/glass-button.stories.tsx（抜粋）
const meta = {
  title: 'CSF/Glass Button',
  component: Button,
  args: { variant: 'glass' },
  decorators: [(Story) => <div style={{ padding: 12 }}><Story /></div>],
  parameters: { storycanvas: { height: 96 } },
  excludeStories: ['sharedArgs'],
};
export default meta;
export const Glass = { args: { children: 'Continue' } };
export const Filled = { name: 'Filled', args: { variant: 'filled', children: 'Save changes' } };
export const CustomRender = {
  args: { variant: 'filled', size: 'lg' },
  render: (args) => <Button {...args}>Deploy</Button>,
};
```

### 検証結果（2026-12-07・実 Chrome 158 / 1600×900 / DPR1）

| 検証 | 実測 | 判定 |
|---|---|---|
| 展開数 | 2 story / 8 variant × theme 2 × width 2 = **32 インスタンス**（`?tags=csf`） | **合格** |
| 表示名 | CSF3 `name`（`Outline (custom name)`）と CSF2 `storyName`（`Destructive (storyName)`）が反映 | **合格** |
| excludeStories | ヘルパー export `sharedArgs` は展開されない | **合格** |
| decorator | 16 ノードに wrapper が適用（`[data-storybook-decorator]`） | **合格** |
| 寸法上書き | meta height 96 / story 上書き 104 / 別ストーリー 64 を bodyHeight に反映 | **合格** |
| コンソール | error 0（favicon 404 解消のため SVG favicon を追加） | **合格** |

回帰（2026-12-07・既定カタログは CSF 32 件追加で 264 → 296 インスタンス）:

| 検証 | 実測 | 判定 |
|---|---|---|
| VRT 100（forceLive, 3 run） | 5,496 / 4,468 / 4,651 ms → 中央値 4,651 ms（changed 100/100） | **合格**（<10 s） |
| DOM 300（起動スモーク） | 300/300 マウント・1,378 ms・error 0 | **合格** |

証拠: `../GPUStory-verify/phase4/`（csf-verify.json / csf-matrix.png / dom300-smoke.json / ../vrt-parallel.json）

## Phase 5（2026-12-07）: ロケール軸

theme × width に locale を加え、`variant × theme × width × locale` の直積で展開する。既定ロケールは `['ja']`（従来と同じ件数を維持）。ストーリー側は `meta.locales`（ネイティブ）/ `parameters.storycanvas.locales`（CSF）で軸を宣言し、render は `ctx.locale` / `context.globals.locale` で切り替える。

### 実装

| 項目 | 内容 |
|---|---|
| 軸の展開 | `src/matrix/expand.ts` が `variant → locale → theme → width` の順に直積。キーは `.../theme/width/locale`、ラベル末尾に ` · locale` |
| 行の並び | `src/matrix/layout.ts` の行キーは `locale/theme/width`、ソートは theme → width → locale |
| ネイティブ story | `StoryMeta.locales?: readonly string[]`。render に `ctx.locale` を渡す（`src/stories/types.ts`） |
| CSF | `parameters.storycanvas.locales`。`context.globals = { theme, width, locale }` |
| デモ | `src/stories/demo/locale.story.tsx`（保存/キャンセル）と `src/stories/csf/locale-banner.stories.tsx`（こんにちは/Hello） |

### 検証結果（2026-12-07・ego lite / ego-browser nodejs / 1600×900 / DPR1）

主証拠は ego lite の実行結果。`ego-browser nodejs` に検証スクリプトを渡し、`Emulation.setDeviceMetricsOverride` を 1600×900 に設定、CDP で console / exception / HTTP 4xx を収集した。実出力: `../GPUStory-verify/phase5/egolite/verify.json`。

| 検証 | 実測 | 判定 |
|---|---|---|
| ロケール展開（`?mode=gpu&tags=locale&force=1`） | 16 インスタンス（ネイティブ 8 + CSF 8）、ja 8 / en 8、キーは `/ja`・`/en` 終端、行 8 種 | **合格** |
| コピー切替 | 保存 / Save / キャンセル / Cancel（ネイティブ）＋ こんにちは / Hello（CSF `globals.locale`） | **合格** |
| 非対応ストーリーの既定 | `?q=button` 44 件がすべて ` · ja`（未宣言は ja のみ展開） | **合格** |
| VRT 100（forceLive, 3 run） | 11,374 / 7,072 / 9,626 ms → 中央値 **9,626 ms**（changed 100/100） | **合格**（中央値 <10 s。1 run 目は 11.4 s で単発ゲート超過） |
| DOM 300 bench（3 run） | 68.2 / 68.4 / 68.8 fps → 中央値 **68.4 fps**（p95 33.3 ms） | **合格**（≥60 fps） |
| コンソール / 例外 / HTTP 4xx | CDP シグナル 0 件・in-page エラー 0 件（拡張機能由来も 0） | **合格** |

当時の補助記録（puppeteer-core / 実 Chrome 158、同一アサーション。現在は `npm run verify:*` の ego lite 版に置換）: locale-verify.json 合格（16 件・8 行・ja/en コピー・error 0）、VRT 中央値 8,440 ms（8,440 / 9,839 / 7,827）、DOM 300 起動スモーク 300/300 マウント・1,181 ms・error 0。

証拠: `../GPUStory-verify/phase5/egolite/`（verify.json / locale-matrix.png）、`../GPUStory-verify/phase5/`（locale-verify.json / vrt-parallel.json / dom300-smoke.json / locale-matrix.png）。

## Phase 6（2026-12-07）: トップレイヤー / ポータル

Dialog / Sheet / Popover をスナップショットに載せる。gpucanvas の snapshot はノード部分木のラスタライズなので、ブラウザの真のトップレイヤー（`showModal()` / Popover API）や `document.body` への portal は原理的に写らない。そこでセル内にポータルホストを作り、そこへオーバーレイを描く「セルスコープのトップレイヤー」で実装した。既存ストーリー・VRT には影響しないオプトイン方式。

### 実装

| 項目 | 内容 |
|---|---|
| ポータル基盤 | `src/stories/StoryPortal.tsx` — セル内容に `[data-toplayer-host]` を置き `createPortal` で送る。host は `absolute inset-0 / z-index:10 / pointer-events:none`、パネル・バックドロップ・トリガーのみ `pointer-events:auto` |
| 部品 | `src/components/toplayer.tsx` — `CellDialog`（`role=dialog|alertdialog` + バックドロップ）、`CellSheet`（右シート）、`CellPopover`（アンカー付き・バックドロップなし） |
| デモ | `src/stories/demo/toplayer.story.tsx` — Dialog / Confirm / Sheet / Popover / Interactive（`useState` で開閉）。height 224、幅 375/768 × テーマ 2 |
| 描画 | オーバーレイはノード内の実 DOM。`absolute` + DOM 順（paint 順）で重なりを決定し、`showModal()` は使わない |

標準 Storybook のように `document.body` へ出す Radix/floating-ui 既定の portal を使う場合は、`container` をセル内ホストへ差し替える必要がある。

### 検証結果（2026-12-07・ego lite / ego-browser nodejs / 1600×900 / DPR1）

`?mode=gpu&tags=toplayer&force=1` で CDP 収集（console / exception / HTTP）付きで検査。実出力: `../GPUStory-verify/phase6/verify.json`。

| 検証 | 実測 | 判定 |
|---|---|---|
| 展開 | 20 インスタンス（5 variant × theme 2 × width 2） | **合格** |
| 寸法 | 全パネルがフレーム本体（`getElementRect`）内。dialog / confirm / sheet のバックドロップは body と一致（±1.5px）、popover は body 基準 (16, 64) に固定 | **合格** |
| 重なり | パネルはバックドロップの後に描画（DOM 順 FOLLOWING）、z-index は auto で paint 順に従う | **合格** |
| 描画証明 | パネル画素 light = rgb(255,255,255) / dark = rgb(23,23,23)。オーバーレイを非表示にすると 768×224 セルの snapshot が changed 172,032px（bounds 768×224）変化 | **合格**（snapshot 内に実在） |
| 操作（DOM モード） | Cancel クリックでオーバーレイ消滅・「Open dialog」出現、クリックで再表示（実マウス入力） | **合格** |
| コンソール / 例外 / HTTP 4xx | CDP シグナル 0 件・in-page エラー 0 件 | **合格** |
| VRT 100 回帰（3 run） | 7,245 / 7,151 / 7,295 ms → 中央値 **7,245 ms**（changed 100/100）。初回バッチでは 1 run 18.4 s の外れ値あり（中央値 9,387）。再実行で安定 | **合格** |
| DOM 300 回帰（3 run） | 59.3 / 61.2 / 62.4 fps → 中央値 **61.2 fps**（p95 33.4–40.8 ms）。定常 13 run の中央値 61.3 fps | **合格**（≥60）だが余裕は小さい |

注記:
- DOM 300 はバッチにより中央値 59.6 fps まで下がる回があった。A/B（toplayer ストーリーを一時退避）でも 43.9 fps まで落ちたため、変動は環境要因が支配的。Phase 5 の 68.4 fps からは約 7 fps 低く、jank は 16% → 25–27% に増えた。新規 20 セルの全画面バックドロップ／影が寄与し得るため、性能余裕は今後の課題
- 初回計測バッチでは VRT の 1 run・DOM の 1 run がコールドスタートで大きく外れる（25 fps 台）。計測はウォームアップ 1 回を捨てて中央値で判定した

証拠: `../GPUStory-verify/phase6/`（verify.json / regression-rerun.json / dom-clean.json / dom-shadow-md.json / dom-ab-without.json / dom-final.json / toplayer-gpu.png / toplayer-final.png / dom-interactive-reopened.png）

## Phase 7（2026-12-07）: 編集モード（セル内 drag / resize）

inspection only だった操作を、セル内容の実 DOM を gpucanvas エディタで直接移動・リサイズできる編集モードへ拡張した。既定は OFF（Toolbar「Edit」/ キー `e` / `?edit=1`）で、閲覧・VRT の既定挙動には影響しない。編集結果はストーリー args ではなく React の UI 状態に保持し、再マウント後に再適用する最小実装。

### 実装

| 項目 | 内容 |
|---|---|
| 編集エンジン | gpucanvas `useEditor` の編集設定（`pick` + `trigger:'click'` + `onTransform`）。ダブルクリックでセル内容へドリルし、選択レイヤーをドラッグ移動・8 ハンドルでリサイズ。スナップはエディタ既定（ON） |
| ピック | `pickContent()` — `.sc-frame-content` の内側だけを対象に祖先を outer 優先で返す。フレーム枠・バックドロップは選択不可、ノード（セル）自体の move/resize は対象外 |
| 適用 | `applyTransform(canvas, event)` をそのまま使用（`style.translate` と `width`/`height` に反映） |
| 保持 | `src/canvas/edits.ts` — `ElementEdit { path, translate, width, height }`。`.sc-frame-content` からの子インデックス path で識別し、React の UI 状態 `edits` に保持。GPU↔DOM 再マウント後に再適用（`window.__scEdits` で参照可） |
| LOD | 編集済みインスタンスは `forceKeys` に入れて live を維持 |
| 入口 | Toolbar「Edit」/ キー `e` / `?edit=1`。ON 時は StatusBar に操作ヒント。OFF に戻すと選択・ドリル状態をクリア |

### 検証結果（2026-12-07・ego lite / ego-browser nodejs / 1600×900 / DPR1）

実出力: `../GPUStory-verify/phase7/verify-edit.json`（操作）・`regression.json`（回帰）。

| 検証 | 実測 | 判定 |
|---|---|---|
| ドリル（GPU） | セル中心を CDP dblclick → 選択ピル `343 × 65`（story root を選択） | **合格** |
| 移動（GPU） | スクリーン +80/+40 ドラッグ → world rect x 33→253.97, y 96.75→192、translate `220.968px 95.25px`、`__scEdits` に path `[0]` を記録 | **合格** |
| リサイズ（GPU） | se ハンドル +60/+40 → world width 343→508.72、inline `width: 508.726px` / `height: 174.984px` | **合格** |
| 移動・リサイズ（DOM） | 同手順で translate `-138.105px 95.25px`（world x 33→-105.1）、リサイズで width 481.11 | **合格** |
| 保持 | GPU で編集 → DOM へ切替 → GPU へ戻しても translate `220.968px 95.25px` で再適用 | **合格** |
| 副作用 | 未編集の隣接 3 セルは translate 空のまま | **合格** |
| コンソール / 例外 / HTTP 4xx | 編集ラン 2 本（CDP イベント 815 / 685 件走査）で 0 件 | **合格** |
| VRT 100 回帰（3 run） | 7,258 / 6,638 / 6,878 ms → 中央値 **6,878 ms**（changed 100/100） | **合格**（Phase 6 の 7,245 ms と同等） |
| DOM 300 回帰（編集 OFF 3 run） | 64.8 / 64.9 / 62.4 fps → 中央値 **64.8 fps** | **合格** |
| DOM 300 回帰（編集 ON 3 run） | 64.1 / 63.1 / 63.3 fps → 中央値 **63.3 fps** | **合格**（寄与は約 1.5 fps / 2%） |

注記:
- Phase 6 で観測した DOM 300 の 61.2 fps は、今回は同じ URL で編集 OFF でも 64.8 fps だった。編集モードの寄与（−1.5 fps）より環境変動の方が大きい。Phase 6 の A/B でも環境要因が支配的だった
- リサイズは inline height も設定するが、セル内レイアウトが高さを制約する場合は `getElementRect` の高さが変わらない（GPU 実測で height 64.5 のまま）。移動・リサイズ後のセル外へのはみ出しはクランプしない
- ダブルクリックはブラウザの dblclick として送る必要がある。ego lite の `page.mouse.click` 2 回では dblclick にならず（実測 dblclick=0）、CDP `Input.dispatchMouseEvent` の `clickCount: 2` で通る

### 残項目（仕様の空白として未実装）

- スナップ: gpucanvas エディタ既定（ON、近傍エッジ/中心へ吸着）。カスタムスナップ・OFF 切替 UI はなし
- 最小サイズ: エディタ既定の 1px。実用最小・アスペクト比固定はなし
- 複数選択: なし（marquee OFF、単一レイヤーのみ）
- セル（ノード）自体の移動・リサイズ: なし（内容のみ）
- 保持: セッション内の UI 状態のみ。リロードで消え、story args・ファイルへは書き戻さない
- はみ出し: 移動・リサイズ後のセル内クリップ・自動整列はなし

これらは Phase 8 で解消した（次節）。

証拠: `../GPUStory-verify/phase7/`（verify-edit.json / regression.json / gpu-verify.png / dom-verify.png）

## Phase 8（2026-12-08）: 編集モードの仕上げ（スナップ切替・複数選択・セル移動・永続化・クランプ）

Phase 7 の残項目を解消した。操作モデルは「セル枠」と「セル内容」の 2 スコープに分かれる。シングルクリック = セル枠を選択、再クリック / Enter = 内容へドリル、`Esc` = 内容 → セル → 解除の階層。編集結果はインスタンスキー単位で `localStorage` に保存し、リロード後に再適用する。

### 実装

| 項目 | 内容 |
|---|---|
| スナップ ON/OFF | `?snap=0`・キー `s`・Toolbar「Snap / Snap off」（Magnet アイコン）の 3 経路。既定 ON。切替は `useEditor` の再バインドを伴うため選択はクリアされる |
| 最小サイズ | `MIN_EDIT_SIZE = 8`（`src/canvas/edits.ts`）。内容・セル枠の両方に同じ値を適用 |
| 複数選択 | 編集モードの空白左ドラッグでマーキー（`createMarquee`）。gpucanvas 本体の空ドラッグ = カメラパンと衝突するため、ウィンドウのキャプチャ段階で伝播を止め、パンとエディタのクリック処理を抑止。空白クリックは選択解除。Shift クリックの追加選択はエディタ既定のまま |
| セル枠の移動・リサイズ | セルノード選択時の move / 8 ハンドル resize を `onNodeRects` で受け、`__scNodeRects` → `nodeRects` state → `StoryFrame` の `rect` prop で適用。内容編集とは選択スコープで分離 |
| クランプ | `clampTransform()` — セル枠はキャンバス bounds 内、内容は所属 `.sc-frame-body` 内。単体 move は矩形の可動域、複数 move は共通デルタの交差区間、複数 resize はレイヤー毎にクランプ |
| 保持 | `storycanvas.edits.v1` に `{ content, nodes }` を保存（検証付きロード）。インスタンスキー（story id + variant）をキーとし、リロード後に再適用。`?force=1` 等の再マウントも同様 |
| リセット | Toolbar「Reset」（3 秒間の 2 段階確認）。state・storage を消して `resetEpoch` でキャンバスを再マウントし、story 既定配置へ戻す。story args への書き戻しは今回のスコープ外 |
| ドリル | 選択済みセルの再クリック（450ms・4px スロップ・同要素）で合成 `dblclick` を dispatch、Enter でも内容へ。編集モードの Esc はエディタの階層に委譲 |

### 検証結果（2026-12-08・ego lite / ego-browser nodejs / 1480×720〜1492×732 / DPR2 / 120Hz）

実出力: `../GPUStory-verify/phase8/`（`gpu-*.png` / `dom-*.png` / `regression.json`）。数値は `page.evaluate` で `__scCanvas` / `__scNodeRects` / `__scEdits` から取得した実測。

| 検証 | 実測（GPU） | 判定 |
|---|---|---|
| シングルクリック | セル選択（label `cell`、ピル = セル矩形）。1 クリックでは内容へ潜らない | **合格** |
| 再クリック / Enter ドリル | 再クリックで `Edit[内容]`、Enter でも同様 | **合格** |
| 内容の移動クランプ | セル body 内に収まる（translate `16px 15.75px` は body 内、外縁ドラッグで body 境界に停止） | **合格** |
| 内容的 resize | 343→609.50 px 幅（`width: 609.504px`）、高さ 250.09 | **合格** |
| 最小サイズ | スナップ OFF で 8×8 | **合格** |
| セル枠の移動クランプ | world (393, 1176, 407, 136) でキャンバス内に停止 | **合格** |
| セル枠の resize クランプ | 最大で (0, 0, 800, 1312) = bounds 一致 | **合格** |
| スナップ A/B | 隣接セル境界から 4 screen px: ON → y 216、OFF → y 204.591（target 204.5913） | **合格** |
| マーキー複数選択 | 2 セル選択 → まとめて移動 +171.13 / +85.57、3 セル目は無変化 | **合格** |
| 複数 resize | 2 セルとも 552.46 × 168.76 | **合格** |
| 保持（リロード） | セル (171.13, 141.57, 407, 136) + translate `16px 15.75px` が reload 後に完全一致 | **合格** |
| リセット | セル (0, 56)、translate 空、storage null | **合格** |

| 検証 | 実測（DOM） | 判定 |
|---|---|---|
| 内容 resize | 407→609.50 × 250.09、隣接セル (0, 216, 407, 136) は不変 | **合格** |
| 最小サイズ / クランプ | 8×8（snap off）／resize 最大 (0, 0, 800, 1312) | **合格** |
| スナップ UI | ボタン `Snap off` ↔ `Snap`、`__scEditState.snap` が追従 | **合格** |
| マーキー + まとめ移動 | 2 セル +171.13 / +85.57、3 セル目不変 | **合格** |
| 保持・リセット | reload 前後で nodeRect / translate / storage 完全一致、Reset で全消去 | **合格** |
| コンソール / 例外 / HTTP 4xx | 上記シナリオの CDP 走査で 0 件 | **合格** |

| 回帰 | 実測 | 判定 |
|---|---|---|
| VRT 100（GPU, 3 run） | 7,147 / 6,753 / 7,798 ms → 中央値 **7,147 ms**（changed 100/100） | **合格**（Phase 7 の 6,878 ms と同等、<10 s） |
| DOM 300（編集 OFF, 5 run） | 60.6 / 59.8 / 59.9 / 58.1 / 57.3 fps → 中央値 **59.8 fps** | **合格**（p50 8.6 ms） |
| DOM 300 の A/B（Phase 7 コミット a97877d、交互 5 run） | 56.6 / 60.6 / 59.6 / 58.4 / 58.9 fps → 中央値 **58.9 fps** | **同等**（Phase 8 が上回る） |
| 例外 / console error / HTTP 4xx | 回帰バッチ全体で 0 件 | **合格** |

注記:
- 長時間稼働していた ego lite ウィンドウでは両ビルドとも DOM 300 が 23–27 fps に落ちた（renderer ~165% CPU・load average ~5.9 の状態）。同一 URL を新規ウィンドウで交互計測すると Phase 7 58.9 / Phase 8 59.8 fps に戻り、差はビルドではなくホスト状態。以後の回帰は新規ウィンドウ + 交互 A/B で判定した
- マーキー導入のため、編集モード中の左ドラッグ空白はパンではなく範囲選択に予約される。パンは中ボタンドラッグ / ホイール、または編集モード OFF を使う（**Phase 9 で Space + 左ドラッグとホイールパンが編集モードでも使えるようになり解消**）
- 内容のグループ resize はレイヤー毎クランプのため、境界では相対サイズが歪み得る（グループ move は共通デルタなので歪まない）（**Phase 9 で共通係数スケールに変えて解消**）
- 極端な SE ハンドル超過で矩形が反転し、左上がキャンバス原点へ寄るケースがある（クランプ後の座標は bounds 内）（**Phase 9 で全ハンドル最小 8px 停止に変えて解消**）
- 保持はインスタンスキー単位の localStorage。ストーリー定義や variant 構成が変わると編集は適用されない（Reset で消去可能）（**Phase 9 でキーと構造指紋による検証・自動破棄を入れて解消**）

## Phase 9（2026-12-08）: 残制約の解消（パンとマーキー・スナップ切替・グループ比率・ハンドル反転・定義変更時の整合）

Phase 8 の「既知の制約」に残っていた編集モードの 5 項目を実装で解消した。操作モデルは Phase 8 から変えない（セル枠 / セル内容の 2 スコープ、シングルクリック = セル、再クリック / Enter = 内容）。

### 実装

| 項目 | 内容 |
|---|---|
| パンとマーキーの共存 | 空白左ドラッグはマーキーのまま。カメラ移動は **Space + 左ドラッグ** / **中ボタンドラッグ**（ノード・ハンドル上でも可）/ **ホイール**（Ctrl+ホイールでズーム）。Space は入力欄（`input` / `textarea` / `contenteditable`）では奪わない。Space パン開始時にフォーカスを外し、keyup がボタンを発火しないようにした。判定は gpucanvas 本体と同じ `data-gpucanvas-surface` 属性で行い、ハンドルやノード部分木に落ちた pointerdown は止めない |
| スナップ切替の選択維持 | `useEditor` は snap 変更で再バインドし cleanup で `setSelected([])` するため、切替直後に `selectionRef` から `set()` で選択を戻す。内容スコープは `set()` が scopes を空にするので `scopeLost` を立て、次に内容の上を押した時点で `repairScope()` がセル選択 → 合成 `dblclick` で元の内容まで掘り直す。ハンドル操作はスコープを見ないので即座には掘り直さない |
| グループ resize の比率 | `clampResize()` はレイヤー毎のクランプをやめ、**全レイヤー共通の係数**（各レイヤーの `scaleToFit` の最小値）で `from` からの変位を縮める。グループ全体が同じ比率でスケールするので相対サイズが崩れない。固定コーナーは動かさない。最小 8px とセル内（内容）/ キャンバス bounds（セル枠）のクランプは維持 |
| ハンドル反転の停止 | 8 ハンドルすべてで、縮小方向は最小 8px で止まり反転しない。`clampResize` は負の width / height を正規化した上で `scaleToFit` の実行可能係数（`lo <= hi`）を適用し、成立しなければ係数 0（= 変位なし）にする |
| 定義変更時の整合 | 保存済み編集を **キー**と **path + 構造指紋**で検証する。`pruneStore()` が現在の定義に無いキーを破棄（フィルタやクエリではなく `expanded` = 定義 universe で判定）。`applyEdits()` は `path` が指す要素の指紋（`tagName\|子数\|先頭 4 子の tag\|textLength`）が一致しない編集を適用せず捨てる。store は `storycanvas.edits.v2`（`{version:2, content, nodes}`）。v1 は指紋を持たず検証できないため移行せず破棄 |
| 内容の再配置 | gpucanvas の `applyTransform` は `translate` を 1 成分（`-16px`）で書くことがある。クランプ後の矩形と実測のずれを translate に足す補正は、X / Y を別々にパースする（1 成分表記を 0 扱いにしない）。`measureNow()` は非対話サブツリーでもスケール不変で実測する |

### 操作（編集モード）

| 操作 | 動作 |
|---|---|
| クリック | セル枠を選択。選択済みセルを再クリックすると内容へドリル（Enter でも可） |
| 空白左ドラッグ | 範囲選択（マーキー）。カメラは動かない |
| 空白クリック | 選択解除 |
| Space + 左ドラッグ | カメラ移動（空白でなくても可） |
| 中ボタンドラッグ | カメラ移動（ノード・ハンドル上でも可） |
| ホイール / Ctrl + ホイール | パン / ズーム |
| ドラッグ / 8 ハンドル | 選択レイヤーの移動 / リサイズ（最小 8px、セル内・キャンバス内にクランプ） |
| `s` / Toolbar「Snap」 | スナップ切替（選択は維持） |
| `Esc` | 内容 → セル → 解除 |
| Toolbar「Reset」 | 2 段階確認で編集を全消去 |

### 検証結果（2026-12-08・ego lite / ego-browser nodejs）

実出力: `../GPUStory-verify/phase9/`（`verify-gpu.json` / `verify-dom.json` / `regression.json` / `harness-*.js`）。数値は `page.evaluate` で `__scCanvas` / `__scNodeRects` / `__scEdits` / `__scLastTransform` から取得した実測。

| 検証 | 実測（GPU） | 実測（DOM） | 判定 |
|---|---|---|---|
| Space + 左ドラッグ | カメラ移動あり、対象ノード不変 | 同左 | **合格** |
| 中ボタンドラッグ | カメラ移動あり、対象ノード不変、transform 発生なし | 同左 | **合格** |
| ホイール / Ctrl+ホイール | パンとズームが効く、対象ノード不変 | 同左 | **合格** |
| 空白左ドラッグのマーキー | カメラ不変、2 セル選択、同一デルタで移動 | 同左 | **合格** |
| スナップ切替（セル選択） | 切替後も選択維持、移動できる | 同左 | **合格** |
| スナップ切替（内容選択） | `Edit[内容]` 維持、幅 343.0 のまま編集可、セル不変 | 同左 | **合格** |
| スナップ切替（複数 + ハンドル） | 2 レイヤー維持、resize 継続 | 同左 | **合格** |
| スナップ切替（複数 + 押下） | 1 レイヤー維持、move 継続 | 同左 | **合格** |
| グループ resize | 2 セルの倍率 w 1.9656 / h 4.2432 が一致、左上アンカー不変、3 セル目不変 | 同左 | **合格** |
| 内容 8 ハンドル（±900px） | 全 8 ハンドルで反転なし・アンカー維持・body 内 | 同左 | **合格** |
| セル枠 8 ハンドル（±900px） | 全 8 ハンドルで反転なし・アンカー維持・bounds 内 | 同左 | **合格** |
| リロード保持 | store version 2、node rect と translate が一致、編集 1 件 | 同左 | **合格** |
| 定義変更時の整合 | 架空キーは破棄、指紋不一致 / path 欠落 / 非 px 値は適用されず、誤適用なし、有効な node rect は保持 | 同左 | **合格** |
| v1 store | 読み込み時に削除され、内容も node rect も適用されない | — | **合格** |
| フィルタ往復 | フィルタ中に編集が保持され、戻しても同じ値 | 同左 | **合格** |
| Reset | storage null、既定配置へ復帰 | 同左 | **合格** |
| コンソール / 例外 / HTTP 4xx | CDP 走査で 0 件 | 0 件 | **合格** |

### 回帰（Phase 8 コミット dcc27eb との交互 A/B）

| 回帰 | 実測 | 判定 |
|---|---|---|
| VRT 100（GPU, 7 run） | 現行 7,446 / 8,669 / 11,156 / 12,719 / 13,398 / 19,941 / 25,352 ms → 中央値 **12,719 ms**。dcc27eb 7,066 / 9,470 / 12,443 / 16,473 / 18,407 / 22,067 / 38,047 ms → 中央値 **16,473 ms**。changed は両ビルドとも 100/100 | **同等**（現行が上回る） |
| DOM 300（編集 OFF, 15 run） | 現行 中央値 **54.3 fps**（29.6–59.6）、dcc27eb 中央値 **54.5 fps**（49.2–60.2）。ウォームな新規ウィンドウの先頭 2 ペアは現行 59.3 / 59.6、dcc27eb 59.9 / 60.2 | **同等** |
| 例外 / console error / HTTP 4xx | 全バッチ 0 件 | **合格** |
| `tsc --noEmit` / `vite build` | いずれもエラー 0 | **合格** |

注記:
- Phase 8 が記録した VRT 7,147 ms は、今日の同一ホストでは dcc27eb 自身も再現しない（中央値 16,473 ms）。今日の実行は `waitSettle` が 4,000 ms の上限に張り付く（settleMs 4,012–4,239）ため、それだけで約 4 秒が乗る。絶対値の比較ではなく、同一セッション内の交互 A/B で判定した
- DOM 300 も 3 ラウンドで差の符号が入れ替わった（現行 −1.3 / +1.9 / −0.7 fps）。全 15 run をプールすると 54.3 vs 54.5 fps で、ビルド起因の差は無い
- 各ラウンドの最初の 1 run は新規ウィンドウのコールドスタートで 30 fps 前後に落ちる。判定からは除外せず中央値で見た

## Phase 10（2026-12-08）: プラグイン API / 注釈 UI / AI 連動 / PR コメント同期

企画書 Phase 3 の残り 2 項目（Git/PR コメント同期・プラグイン API）と、コア機能 4「AI エージェント協働レビュー」の残りを実装した。既存 4 パネル（Inspect / Film / Bench / VRT）は内蔵プラグインとして同じ API に載せ替え、Marks と AI の 2 パネルを同じ API で足した。AI は**キャンバスの操作専用**で、story の生成やコードの編集はしない。

### プラグイン API

`src/plugins/types.ts` が公開インターフェース。`id`（`[a-z0-9-]{2,32}`）/ `title` は必須、`icon` / `placement` / `order` / `onActivate` / `render` は任意。`render` を持つプラグインだけがパネルを持ち、`onActivate` があればボタン押下でそれが走る（既定はパネル開閉）。

```tsx
// src/plugins/external/hello.plugin.tsx
import { Sparkles } from 'lucide-react';
import type { StorycanvasPlugin } from '../types';

export const hello: StorycanvasPlugin = {
  id: 'hello',
  title: 'Hello',
  icon: Sparkles,
  placement: 'right',
  order: 200,
  render: (ctx) => (
    <section className="fixed right-3 top-14 z-20 rounded-lg border p-3 text-xs">
      {ctx.layout.instances.length} cells / {ctx.marks.length} marks
      <button type="button" onClick={() => ctx.actions.fit()}>Fit</button>
    </section>
  ),
};
```

外部プラグインの追加経路は 2 つ。

| 経路 | 方法 |
|---|---|
| ファイル | `src/plugins/external/*.plugin.tsx` に置き、`StorycanvasPlugin` を export する（`import.meta.glob` で eager 収集） |
| 実行時 | `window.StoryCanvas.registerPlugin(plugin)` / `unregisterPlugin(id)` / `listPlugins()` / `version`（`PLUGIN_API_VERSION = 1`） |

`PluginContext` は読み取り（`canvas` / `mode` / `busy` / `zoom` / `query` / `tags` / `activeTags` / `layout` / `selection` / `selectionKey` / `drillPath` / `openIds` / `bench` / `vrt` / `baselines` / `baselineResult` / `film` / `canRecordFilm` / `marks` / `extraInstances`）、`PluginActions` は操作（`fit` / `setQuery` / `toggleTag` / `setTags` / `openPanel` / `closePanel` / `togglePanel` / `keyOfNode` / `selectLayer` / `clearSelection` / `drillTo` / `getCellRect` / `moveCell` / `focusCell` / `runBench` / `runVrt` / `saveBaselines` / `compareBaselines` / `deleteBaseline` / `refreshBaselines` / `startFilm` / `stopFilm` / `clearFilm` / `addMark` / `removeMark` / `setMarkResolved` / `addExtraInstances` / `clearExtraInstances`）。Toolbar のボタン列は登録済みプラグインから生成するので、プラグインを足すだけでボタンが増える。

npm publish はしない（`private: true` のまま）。`npm pack` は可能で、検証時は 92 files / 447.7 kB（unpacked 1.4 MB）。

### 注釈 UI と単一ストア

Marks パネル（Toolbar「Marks」）で pin / note の追加・削除・resolved 切替・markdown コピーを行う。ストアは 1 つで、ページ描画・dev サーバー・ファイル・MCP が同じものを見る。

- REST: `GET/POST/DELETE/PATCH /__storycanvas/agent/marks` → `.marks/marks.json`（PATCH は `resolved` / `text` を更新）
- ページ: `createMarks` で描画（resolved は描かない）。追加時の対象は選択中の要素、無選択ならビュー中央
- MCP: `mark` / `marks` / `unmark` / `resolve` / `export` / `pr_comment` が同じ REST を叩き、ページへ `mark:add` / `mark:remove` を enqueue して描画を同期する

### MCP 追加ツール（Phase 10 時点 9 tools）

| tool | 入力 | 動作 |
|---|---|---|
| `resolve` | `id`, `resolved?` | PATCH で resolved を切り替え、ページの描画も更新 |
| `pr_comment` | `pr`, `repo?`, `body?`, `dryRun?` | `export` の markdown（または `body`）を GitHub PR へコメント投稿 |

`pr_comment` の仕様:

- `pr` は PR URL / `owner/repo#N` / 番号のみ の 3 形式を解釈。`repo` 省略時は URL → `gh repo view --json nameWithOwner` の順で決める（作業ディレクトリは `STORYCANVAS_REPO_DIR`、既定は `process.cwd()`）
- 投稿は `gh pr comment <n> --repo <repo> --body-file -` を shell なしで spawn。**トークンは扱わず、既存の gh 認証をそのまま使う**（タイムアウト 30s で SIGKILL）
- `dryRun: true` / PR 番号が解釈できない / リポジトリが特定できない / `gh` が失敗、のいずれでも投稿せず下書きを返す（`isError` は付けない）。成功時のみ `{posted:true, repo, pr, url}`

### AI 連動（キャンバス操作専用）

Toolbar「AI」で自然言語操作。プロバイダは OpenAI 互換で、`.env` で差し替える。**AI は操作専用**で、story の生成・コードの編集・ファイル書き込みはしない（コンポーネントの書き出しは Toolbar「Export」の別経路で、AI ツールからは呼ばない）。

```sh
# .env（.env.example を参照）
STORYCANVAS_AI_BASE_URL=http://127.0.0.1:8080/v1   # llama.cpp / oMLX / OpenAI 互換 API
STORYCANVAS_AI_MODEL=
STORYCANVAS_AI_API_KEY=                            # localhost の base URL では不要
```

- `STORYCANVAS_AI_*` が無ければ `OPENAI_BASE_URL` / `OPENAI_MODEL` / `OPENAI_API_KEY` にフォールバックする
- キーは Vite の dev サーバー（`/__storycanvas/ai/*`）だけが読む。ブラウザへ渡るのは `GET /status` の `{configured, mock, model, baseUrl}` だけ（**キーは返さない**）。`POST /chat` はサーバー側から `${base}/chat/completions` を叩く（60s タイムアウト、tools 非対応エンドポイントは 400 で tools なし再試行）
- 未設定（`configured: false`）のときはモック応答に落ちる。**キーが無くてもビルドと既存テストは通る**。パネルのチップは `mock` / `live: <model>` で切り替わる
- ツールは 7 種: `center_cell` / `focus_cell` / `move_cell` / `add_instances` / `add_mark` / `set_filter` / `describe_canvas`。1 ターンで最大 2 ラウンドまでツール実行する
- `PluginActions` に story 書き込みは無い。dev サーバーの `/__storycanvas/ai/*` は `status` と `chat` だけで、`POST /__storycanvas/ai/story` は 404
- モック経路（`src/core/mock.ts`）は同じ 7 ツールを決定的に選ぶ。「story を生成して」にはツールを呼ばず、生成しない旨を返す
- `add_instances` の追加セルは `localStorage['storycanvas.ai.instances.v1']` に永続化。同一 (variantId, theme, width, locale) だと layout が 1 セルに畳むため、追加分は `variant#<specId>-<i>` の固有 variantId を持つ（件数はアクション側 1〜50、AI ツール経由 1〜10）

### 検証結果（2026-12-08・ego lite / ego-browser nodejs）

実出力: `../GPUStory-verify/phase11/`（`harness-phase11.js` / `phase11.json` / `run.log`）。`bad`（console error / 例外 / HTTP 4xx）は 0 件。AI 操作は `?q=demo/locale`（8 セル）と全体表示（332 セル）の両方で測った。

| 検証 | 実測 | 判定 |
|---|---|---|
| プラグイン API | `window.StoryCanvas.version === 1`、builtin `inspector / film / bench / vrt / marks / ai`、実行時 register → ボタン出現 / unregister → 消失、`external/*.plugin.tsx` のパネルが `instances=8 marks=0 extra=0 mode=gpu` を描画し 2 回目で閉じた | **合格** |
| 注釈 UI | 追加でページ / dev サーバー / ファイルがすべて 1 件かつ同一 id、対象は `point:` フォールバックではなく実 agent-view id。resolved が 3 つすべてに伝播、削除で 3 つとも 0 | **合格** |
| MCP tools/list | 9 tools（`view, find, capture, mark, marks, unmark, resolve, export, pr_comment`） | **合格** |
| MCP 注釈の統合 | `mark` → 3 ストア 1 件、`resolve` → 3 ストア resolved、`unmark` → 3 ストア 0 | **合格** |
| `pr_comment` dryRun | `投稿しませんでした（dryRun）。対象: ozekimasaki/GPUStory#1` + 下書き、`isError: false` | **合格** |
| `pr_comment` 失敗時 | 存在しない PR 999999 で `投稿しませんでした（gh が失敗: GraphQL: Could not resolve to a PullRequest ...）` + 下書き、`isError: false` | **合格** |
| `pr_comment` URL 解析 | PR URL から `ozekimasaki/GPUStory#999998` を解決 | **合格** |
| AI: 「このセルを中央に」 | `center_cell` がノード rect を (0, 56) → (197, 588) へ移動。期待値（bounds 中央）と一致、`__scNodeRects` の store とも一致、選択維持 | **合格** |
| AI: 「右に 120 動かして」 | `move_cell` で dx=120 / dy=0。rect (197, 588) → (317, 588)、選択維持 | **合格** |
| AI: 「右に 99999 動かして」 | bounds 内へクランプされ x=393（`bounds.x + bounds.width - rect.width`）で止まる | **合格** |
| AI: 「このセルにフォーカスして」 | `focus_cell` でカメラが zoom 1.5（0.2〜1.5 の範囲内）、セル中心のスクリーン座標がビュー中央と誤差 1e-13 px 以内で一致。セル rect は不変、選択維持 | **合格** |
| AI: 「ダークテーマで 3 増やして」 | `add_instances` で 8 → 11 セル。キーは `demo/locale/actions#<specId>-1..3/dark/375/en` で全て固有、タグ `ai`、`storycanvas.ai.instances.v1` に永続化、選択維持 | **合格** |
| AI: 「注釈「レビュー依頼」を付けて」 | `add_mark` で 3 ストアとも 1 件・同一 id、text=「レビュー依頼」、対象は実 agent-view id | **合格** |
| AI: 「現在の状態は？」 | `describe_canvas` が `instances=11 bounds=2093x1312 selection=demo/locale/actions/light/375/en q=demo/locale marks=1` を返し、rect / 件数 / クエリ / 注釈 / 選択のいずれも変化なし（読み取り専用） | **合格** |
| AI: 「button」を検索して | `set_filter` で q=button、表示 44 件 = `filterInstances` と同じ判定で数えた期待値 44 件。全キーが `button` を含み、選択セルは非表示 | **合格** |
| AI: 非表示セルへの操作 | フィルタで消えたセルへ `center_cell` → `セル … が見つかりません` を返し、状態は変化しない | **合格** |
| AI: 「タグ glisse でフィルタして」 | `set_filter` で q='' / tags=['glisse']、表示 192 件 = 期待値 192 件でキー集合も一致、全件が `glisse` タグを持つ | **合格** |
| AI: 「フィルタを解除して」 | q='' / tags=[] で 332 件に復帰。選択キーが復元され、セルの rect も保持（選択の復元） | **合格** |
| AI: 復元後の操作 | 復帰後に「このセルを中央に」→ (5277, 3652) へ移動し、期待値と一致（復元された選択が実際に使える） | **合格** |
| AI: 「story を生成して」 | ツール呼び出しなし。`story の生成はしません` を含む案内だけを返し、`src/stories/generated` は作られない。`POST /__storycanvas/ai/story` は 404 | **合格** |
| 既存検証スイート（Phase 9 ハーネス再実行） | GPU `bad 0` / DOM `bad 0`。前回ベースラインとの差分は GPU の `appliedTranslate` 表記（`16.0001px` → `16px`）のみで、DOM は差分 0、boolean アサーションは全て一致 | **合格** |
| `tsc --noEmit` / `vite build` | いずれも exit 0 | **合格** |

### 未検証と必要な設定

- **実 LLM との疎通は未検証**（資格情報が無いため）。検証はモック経路（`/status` が `{configured:false, mock:true}`）でのみ行った。実 API を叩くには `.env` に `STORYCANVAS_AI_BASE_URL` / `STORYCANVAS_AI_MODEL`（外部 API なら `STORYCANVAS_AI_API_KEY`）を設定して dev サーバーを再起動する。有料 API への呼び出しは行っていない
- **実際の PR へのコメント投稿は未実施**。dryRun と、存在しない PR 番号での失敗経路（下書き返却）だけを検証した
- story の自動生成は実装していない（方針）。story を増やしたい場合は `src/stories/**/*.story.tsx` を手で書く。表示中のコンポーネントの書き出しは Toolbar「Export」から行える（→ コンポーネントとして保存）

## Phase 12（2026-12-08）: 1 コア + 5 経路

AI 操作機能を MCP / CLI / Claude プラグイン / Qoder プラグイン / スキル の 5 経路から使えるようにした。方針は「1 つのコア + 5 つの梱包」で、ツールの名前・スキーマ・説明・ハンドラは `src/core/tools.ts` にだけある。

### 共通コア

- `src/core/tools.ts` — ツール定義 28 件（page scope 14 / server scope 14）+ `mark` 別名（`add_mark` のエイリアス）。`TOOLS` / `ALIASES` / `toolByName` / `aiToolSpecs()` / `mcpToolSpecs()` / `dispatch(name, args, env)` を公開する
  - page scope（`view` / `find` / `capture` / `add_mark` / `center_cell` / `focus_cell` / `move_cell` / `add_instances` / `set_filter` / `describe_canvas` / `stories` / `select_story` / `export_component` / `eval_page`）は `PageCaps { ctx, agent?, export?, eval? }` を受け、ブラウザ内の `PluginContext` で動く
  - server scope（`marks` / `unmark` / `resolve` / `export` / `pr_comment` / `capabilities` / `create_story` / `add_story_variant` / `create_component` / `edit_generated_file` / `export_to_files` / `capture_to_file` / `write_file` / `eval_node`）は `ServerCaps`（HTTP + `requestPage` + `gh` spawn）を受け、dev サーバー側だけで動く
- `src/core/chat.ts` — システムプロンプト・コンテキスト要約・2 ラウンドのツール実行ループ。ブラウザの AI パネルと CLI の `ai chat` が同じループを使う
- `src/core/mock.ts` — 未設定時のモック応答（`src/ai/mock.ts` から移動）
- 消した二重管理: `src/ai/tools.ts`（7 定義）、`src/ai/mock.ts`、`vite/ai.ts` のローカル `ToolSpec`、`mcp/server.mjs` の手書きスキーマ 9 件
- 型は `import type` と `.ts` 拡張子付き import だけで書き、Node の型ストリッピングでそのまま読める（`engines: node >=22.18`、`tsconfig` に `allowImportingTsExtensions`）

### 5 経路

| 経路 | 実体 | コアの読み方 |
|---|---|---|
| MCP | `mcp/server.mjs`（`storycanvas-mcp`） | `tools/list` = `mcpToolSpecs()`、`tools/call` = `dispatch()`。`mcp/runtime.mjs` が Node 側 `ServerCaps` / `ToolEnv` を作る |
| CLI | `cli/storycanvas.mjs`（`storycanvas`） | 同じ `dispatch()`。`view` / `find` / `capture` / `describe` / `mark` / `marks` / `unmark` / `resolve` / `export` / `pr_comment` / `ai chat` / `tools` / `call` |
| Claude プラグイン | `claude-plugin/`（`.claude-plugin/plugin.json` / `.mcp.json` / `commands/*.md` 7 本 / `storycanvas-mcp.mjs`） | 起動口が `mcp/server.mjs` を import するだけ。ツール名は `mcp__plugin_storycanvas_storycanvas__<tool>` |
| Qoder プラグイン | `storycanvas/`（`.qoder-plugin/plugin.json` / `.mcp.json` / `skills/storycanvas/SKILL.md` / `storycanvas-mcp.mjs`） | `.mcp.json` は `${QODER_NODE_RUNTIME}` で同梱 Node を指定。起動口は Claude 版と同一 |
| スキル | `storycanvas/skills/storycanvas/SKILL.md` | CLI と MCP のどちらで叩くかの判断と安全ルールだけを書く。定義は持たない |

接続先は `--base` > `STORYCANVAS_URL` > `http://localhost:5174`、リポジトリ場所は `STORYCANVAS_REPO_DIR` → 起動口の親ディレクトリ → cwd の順で解決する。両プラグインの起動口は「`mcp/server.mjs` を探して import する」だけで、ツール定義を一切持たない（梱包を単体でコピーしても壊れないよう、起動口だけは各自のディレクトリに置いてある）。

### Phase 10 までからの挙動変更

- `add_mark` は `text` の既定値（`AI レビュー`）を廃止した。空の注釈を作りたくなければ `text` を渡す
- `mark` / `add_mark` は page scope になり、**タブが開いていないと保存されない**（Phase 10 まではサーバー側に先に保存していた）。id は生きている agent view で解決するため、古い id は「要素が見つかりません」という明確なエラーになる
- MCP の `tools/list` は 9 → 16 specs（7 つの AI 操作ツールと `mark` 別名が増えた）。MCP サーバーの version は 0.3.0 → 0.4.0
- `vite/agent.ts` の要求 kind に `tool` を追加し、`view` / `capture` の要求 kind は削除した（page scope ツールが `dispatch` 経由で同じことをするため）

### 検証結果（2026-12-08）

実出力は `../GPUStory-verify/phase12/`。dev サーバー（5174）とブラウザタブを接続した状態で実行した。共有ブラウザプロファイルに前回の編集ストア（`storycanvas.edits.v2`）が残っているとセルが画面外へ飛ぶため、検証では退避してから実行している。

| 検証 | 結果 |
|---|---|
| 5 経路ハーネス（CLI / MCP / Claude 起動口 / Qoder 起動口 / 起動口の解決） | 31 項目すべて true、`bad 0` |
| コア定義の一致 | CLI `tools`・MCP `tools/list`・Claude 起動口・Qoder 起動口が `mcpToolSpecs()`（16 件）と name / description / schema / 順序まで一致。`aiToolSpecs()` は 7 件 |
| 起動口の解決 | `cwd=/tmp`・`STORYCANVAS_REPO_DIR` 空でも、無効値（`/tmp`）でも 16 ツール |
| CLI 実測 | `view` 33 要素、`view --rect` 21 要素、`describe` = `instances=8 bounds=800x1312`、`capture view --scale 0.25` = 200x328 PNG（60424 bytes）、`find` 4 hits（全体表示は 497 件中 5 hits）、`mark` → `marks` → `resolve` → 再オープン → `export` → `unmark` がページ・サーバー・ファイルで一致、`pr_comment --dry-run` は `ozekimasaki/GPUStory#1` と URL 解析 `ozekimasaki/GPUStory#999998` で投稿なし |
| AI チャット（モック経路） | `configured=false / mock=true`。`describe_canvas` を呼び、story 生成要求はツール呼び出しなし、`右に 120 動かして` で dx=120 / dy=0 / 選択維持 |
| CLI エラー経路 | 未知ツール `未知のツール: nope`（exit 1）、存在しない id の capture `要素 no-such-id が見つかりません`（exit 1）、引数不足は usage（exit 1） |
| MCP 回帰（`scripts/verify-agent-mcp.mjs` の出力先だけ差し替え） | 9 項目すべて true。`view` 1349 要素・更新 48 ms、`capture` 2740x1860 PNG、注釈の追加・再読込復元・削除 |
| ブラウザ AI 回帰（Phase 11 ハーネス流用） | `bad 0`、`resolvedEverywhere` は page / server / file すべて true、story 書き込み API は POST 404 |
| GPU / DOM 回帰 | それぞれ `bad 0` |
| `claude plugin validate --json --strict` | success、blocking 0。残るのは `ICON_MISSING`（warning）のみ |
| Qoder プラグイン静的チェック | problems 0 / deviations 0（ディレクトリ名 `storycanvas` = manifest の `name`） |
| `tsc --noEmit` / `vite build` / `npm pack --dry-run` | すべて exit 0。pack は 114 ファイル（`storycanvas/` 5 ファイルを含む） |

未検証のもの:

- 実際の Claude Code / Qoder でのプラグイン読み込み、MCP サーバーの起動、スキルの発火
- marketplace 経由の導入（`claude plugin validate` は install 行の追加を勧めるが、marketplace は未作成）
- `pr_comment` の実投稿（dry-run のみ）

## コンポーネントとして保存（10 形式・2026-12-10）

Toolbar「Export」（7 つ目の内蔵プラグイン `src/shell/ExportPanel.tsx`）で、保存するストーリーと形式を選び、表示中のコンポーネントを他フレームワークのコードとして生成する。生成物はパネルにファイルタブ・プレビューとして表示され、コピー / 1 ファイルのダウンロード / すべて保存ができる。既定は React (CSF)。

### 使い方

1. `npm run dev` を起動し、ブラウザで `http://localhost:5174/` を開く
2. Toolbar の「Export」を押して「コンポーネントとして保存」パネルを開く
3. 「保存するストーリー」で対象を選ぶ（既定はキャンバスに表示中のストーリーの先頭）
4. 「保存形式」で 10 形式から選ぶ（既定は React (CSF)）
5. 「生成」を押す。ファイルタブとプレビューに生成結果が出る
6. ファイルタブを切り替えて内容を確認し、「表示中の内容をコピー」または「表示中の内容を保存」で取り出す。「生成したファイルをすべて保存」で全ファイルを一括ダウンロードする

ダウンロードはブラウザの保存先（通常は Downloads）に落ちる。サーバーや story ファイルは変更されない。

| # | 形式（UI 表示順） | 拡張子 | 検証 |
|---|---|---|---|
| 1 | React (CSF)（既定） | `.stories.tsx` | esbuild (tsx) |
| 2 | Vue (SFC) | `.vue` | @vue/compiler-sfc |
| 3 | Svelte | `.svelte` | svelte/compiler |
| 4 | Astro | `.astro` | @astrojs/compiler |
| 5 | HTML + CSS | `.html` | parse5 |
| 6 | Exact (Contract) | `.contract` | `contract-syntax-check`（expo/exact の実パーサ）+ 語彙検査 |
| 7 | React Native | `.tsx` | esbuild (tsx) + RN プリミティブ検査 |
| 8 | Lit | `.ts` | esbuild (ts, decorators) |
| 9 | SolidJS | `.tsx` | esbuild (tsx) + solid-js 検査 |
| 10 | Angular | `.component.ts` | esbuild (ts, decorators) + @angular/compiler `parseTemplate` |

### 保存機構

- ドメイン: `src/export/capture.ts` がインスタンスの DOM を読み、props（`CAPTURE_PROPS`）・テキスト・クラス名を `ExportModel`（componentName / storyName / variants[].tree）に落とす
- 形式: `src/export/registry.ts` の `ExportAdapter`（`id` / `label` / `extension` / `language` / `validator` / `dependencies` / `files(model)`）。`src/export/index.ts` の `BUILTIN_ADAPTERS` が UI の並び順で、先頭が既定の `react`
- 出力: `generateExport(model, formatId)` が `ExportFile[]`（path / content / language）を返し、UI は `Blob` + `<a download>` で保存する。**サーバー API や story ファイルへは書き込まない**
- 自動化フック: `window.__scExport.formats()` / `window.__scExport.generate(model, formatId)`
- 形式の追加: `src/export/adapters/<name>.ts` にアダプタを実装し、`BUILTIN_ADAPTERS`（または `registerExportAdapter()`）へ登録する。UI の選択肢はレジストリから生成される

### 制約

- 10 形式はいずれも「キャプチャした DOM マークアップ（static では StorySpec / StoryMeta）+ 代表 props」の再構成で、元コードの完全復元ではない。動的ロジック・イベントハンドラ本体・条件分岐は含まない（static は初期状態の `when` / `bind` だけ反映する）
- React Native は `View` / `Text` / `Pressable` などの RN プリミティブだけを使う（web タグは不可）。Angular は standalone component + `@if`、Svelte は 5（runes）、Astro は frontmatter + template、HTML は単一ファイル
- Exact (Contract) は `contract-vocab.ts` の語彙（102 タグ / 345 スタイル / 63 属性）に収まる範囲だけを出力する。`data-*` / `class` / `div` / `span` / `h1`〜`h6` / `a` / `img` / `label` / `form` は使わない
- 形式ごとの検証は devDependencies のパーサで行い、実行時にブラウザやサーバーへ依存しない

### 検証（`npm run verify:export`）

`scripts/fixtures/export-model.json` から 10 形式を生成し、上表のパーサで構文検証する。出力先は `--out` / `SC_EXPORT_OUT`、未指定なら `$TMPDIR/storycanvas-export-verify`（`report.json` / `report.md` と各形式の生成物）。2026-12-10 の実行で 10/10 合格（失敗時は exit 1）。Exact は `CONTRACT_SYNTAX_CHECK` に expo/exact の `contract-syntax-check` を指定すると `parse_source_all` まで通す（指定が無い場合は `contract-vocab.ts` との語彙検査のみ）。構文の根拠は expo/exact `@32f7aa21` の `contract/lower/src/tags.rs:485`（`press=action("x")` を受理）と語彙表。

## Phase 13（2026-12-10）: 作成・選択・書き出し・eval を MCP から到達可能にする

これまでの MCP / CLI は「表示中のキャンバスを操作する」経路だった。Phase 13 で、story / variant / component の作成、story の一覧・選択、10 形式の書き出し、ファイル出力、任意 JS 実行を同じコアに追加した。危険操作は既定 off で、dev サーバーのミドルウェアだけが旗を判定する。

### 追加ツール（13 件。既存 16 specs の後ろに追加し、name / description / schema / 順序は不変）

| tool | scope | 入力（主なもの） | 動作 |
|---|---|---|---|
| `stories` | page | `storyId?`, `includeRendered?` | 登録済み story の要約・描画数・インスタンス数を返す |
| `select_story` | page | `storyId`, `variantId?`, `theme?`, `width?`, `locale?` | 一致するセルを選択（`variant#` も基底 ID で照合） |
| `export_component` | page | `storyId`, `formatId?`, `formats?`, `all?`, `mode?` | ExportModel を組み 10 形式を返す。`mode`: `auto`（描画済みなら live / 未描画は snapshot → JSON spec の static）・`live`・`static`（保存済み computed style snapshot を優先。4MB 上限）。ファイル書き込みはしない |
| `eval_page` | page | `code`, `timeoutMs?` | sandbox iframe（allow-scripts のみ）で AsyncFunction 実行（100–30000 ms）。既定は dom モードでタイムアウト時に iframe を破棄。`STORYCANVAS_EVAL_PAGE_MODE=worker` で Blob Worker 実行になり、無限ループでもメインスレッドを塞がない |
| `capabilities` | server | `refresh?` | 旗・許可ルート・export 先・ページ能力・ツール一覧を返す |
| `create_story` | server | `spec`, `mode` (`json`\|`tsx`), `dryRun?`, `reload?`, `waitMs?`, `mount?` | story を生成して登録を待ち、必要なら 1 セルをマウント |
| `add_story_variant` | server | `storyId`, `variant` | 既存 story に variant を追加（JSON / TSX） |
| `create_component` | server | `spec`, `dryRun?` | `src/components/generated/` にコンポーネントを作成 |
| `edit_generated_file` | server | `path`, `content`, `dryRun?` | 生成ファイル（`@generated` / JSON 仕様）を全書換 |
| `export_to_files` | server | `storyId`, `formatId?`/`formats?`/`all?`, `mode?`, `outDir?`, `overwrite?` | ページが無ければサーバー側で snapshot → JSON spec の順に static 生成して保存（`source: server`、`pageDecision` / `elapsedMs` 付き） |
| `capture_to_file` | server | `target`, `scale?`, `path?` | ページ撮影を PNG として保存（既定 `out/captures/`） |
| `write_file` | server | `path`, `content`, `encoding?`, `overwrite?` | 許可ルート配下へ書き込み（既定 overwrite:false） |
| `eval_node` | server | `code`, `timeoutMs?`, `allow?` | 使い捨て子プロセス + vm で JS 実行（SIGKILL timeout・128MB）。`allow` の capability だけ注入: `fs` は readText/readDir/stat/exists の読み取り専用、`net` は origin allowlist 付き fetch、`os` / `process` は限定情報。`child` は廃止（E_DISABLED） |
| `delete_story` | server | `storyId`, `dryRun?`, `reload?` | `gen-` の生成 story をファイルごと削除（ALLOW_WRITE、既定 dryRun:true、手書きは E_FORBIDDEN_PATH） |

MCP の `tools/list` は 16 → 30 specs（29 定義 + `mark` 別名）。CLI には `stories` / `select-story` / `create-story` / `add-variant` / `create-component` / `export-component` / `write-file` / `eval` / `delete-story` / `capabilities` を追加した。Claude プラグインには `/storycanvas:story` と `/storycanvas:export-component` を追加した。

### 生成 story の形

既定は JSON 仕様（`mode: "json"`）。安全側で、DOM はタグ・属性・テキスト・スタイルだけの静的マークアップに限定する。

```json
{
  "id": "checkout-card",
  "title": "Checkout Card",
  "tags": ["generated"],
  "height": 180,
  "markup": { "tag": "div", "className": "card", "children": [{ "tag": "strong", "text": "合計" }] },
  "variants": [{ "id": "default", "label": "Default" }]
}
```

- `validateStorySpec` が id（`[a-z0-9-]`）・タグ許可リスト・`on*` イベント・`javascript:` URL・ノード数上限を検査する
- 書き込み先は `src/stories/generated/`（story）と `src/components/generated/`（component）に固定。パスは `vite/write-guard.ts` が絶対パス・`..`・許可ルート外・拒否セグメント・拡張子・symlink を弾き、一時ファイル + rename で書く
- `mode: "tsx"` は `STORYCANVAS_ALLOW_CODE_GEN=1` が必要。静的 JSX のみを esbuild で構文検査し、`@generated` ヘッダーを付ける
- 書き込み後は `server.hot.send({type:'full-reload'})` と glob ホスト（`loader.ts` / `specSource.ts` / `csf.ts`）の明示 invalidate で登録する。`create_story` は `waitMs` まで登録をポーリングし、`registered` を返す

### 旗（既定はすべて off）

| 環境変数 | 既定 | 有効にする操作 |
|---|---|---|
| `STORYCANVAS_ALLOW_WRITE` | off | 許可ルートへの書き込み、`export_to_files`、`capture_to_file` |
| `STORYCANVAS_ALLOW_SCAFFOLD` | off | `create_story` / `add_story_variant` / `create_component`（JSON） |
| `STORYCANVAS_ALLOW_CODE_GEN` | off | TSX 生成、`edit_generated_file` の実書き込み（dryRun は可） |
| `STORYCANVAS_ALLOW_EVAL_PAGE` | off | `eval_page` |
| `STORYCANVAS_ALLOW_EVAL_NODE` | off | `eval_node` |
| `STORYCANVAS_EVAL_PAGE_MODE` | `dom` | `worker` で `eval_page` を Blob Worker 実行（timeout 時にメインスレッドを塞がない）。スキーマは変えない |

`STORYCANVAS_WRITE_ROOTS`（既定 `src/stories/generated,src/components/generated,out`）、`STORYCANVAS_EXPORT_DIR`（既定 `out/exports`）、`STORYCANVAS_ALLOW_ORIGINS`、`STORYCANVAS_AUDIT` も `.env.example` に記載した。同一ホストからの request は常に許可し、Origin が異なる場合だけ拒否する。

### 安全上の線引き

- **旗はミドルウェアで強制する**。ツール側の `dryRun` 既定 true は事故防止であって認可ではない。旗が無ければ 403 で、必要な環境変数名を返す
- **eval の隔離範囲**。`eval_page` は `sandbox="allow-scripts"`（same-origin なし）の iframe で実行し、親の DOM / localStorage / cookie と network には触れない。既定の dom モードは timeout まで同じメインスレッドを塞ぐため、`STORYCANVAS_EVAL_PAGE_MODE=worker` で iframe 内の Blob Worker に切り替えると timeout 時に iframe ごと破棄できる。`eval_node` は使い捨て子プロセス + `vm` で、生の `require` / `process` / `fetch` を渡さず、`allow` の capability API（読み取り専用 fs / origin allowlist の fetch / os / process 情報）だけを注入する。timeout は SIGKILL、メモリは 128MB、回数・サイズ上限付き。Node 26 の permission model が使える環境では fs read/write と net を OS 側でも絞る。`vm` はセキュリティ境界ではないため、旗は既定 off のままにする
- **ページ能力は fail closed**。起動時に `protocol: 2` を advertise し、古い protocol のページとは 409 で切り離す。`hasExportBuild` 等の能力が無ければ該当ツールは失敗する
- **生成物は git に入れない**。`/out/` と `/.storycanvas/` を `.gitignore` に追加した。検証スクリプトは `finally` で生成ファイルを削除する

### 検証

```sh
npm run test:unit            # scaffold / write-guard の単体
npm run test                 # test:unit + check:contract + lint:test
npm run verify:capabilities  # 旗 off・プロトコル・ツール一覧
npm run verify:authoring     # 作成・登録・variant・マウント・選択・書き出し・書き込み
npm run verify:dynamic       # JSON DSL（state / when / bind / on）と不正 action
npm run verify:delete        # delete_story（gen- 限定・dryRun・HMR 除去）
npm run verify:eval          # page / node eval と隔離・タイムアウト
npm run verify:export        # 10 形式の構文
npm run verify:export-static # 未描画 story の DOM 無し export（10 形式）
npm run verify:session       # full reload 後の選択・フィルタ復元
npm run verify:export-ui     # UI の書き出しパネル（data-testid / waitFor）
npm run verify:mcp           # 既存 MCP 回帰
npm run check:contract       # contract/tools.json と実装の差分検出
npm run lint:test            # verify スクリプトの「推測」を検出
```

`scripts/lib/verify-server.mjs` が各検証用に独立した Vite dev サーバーを起動し、egolite のページを接続する。実 Node のパスを `opts.node` として渡す（ego の `process.execPath` は Vite を起動できない）。2026-12-10 の結果は下表。

| 検証 | 結果 |
|---|---|
| `verify:capabilities` | 旗 off の 403、旧 protocol 409、異 Origin 403、30 specs（一意）、page kinds に eval、export build あり |
| `verify:authoring` | 15 項目すべて true（dryRun 非書込 / 作成後 registered / variant HMR / 1 セル mount / select / CODE_GEN off 拒否 / TSX 拒否 / 不正 id 拒否 / 10 形式書き出し / overwrite 拒否 / edit dryRun 非変更） |
| `verify:eval` | 10 項目すべて true（page 42 / parent DOM・localStorage・network 遮断 / page timeout / node 既定で require・process・fetch 無し / fs は allow 時のみ / node timeout / 例外 / 書き込みは ALLOW_WRITE で拒否） |
| `test:unit` | 17 / 17 pass |
| `tsc` / `build` / `verify:mcp` / `verify:export` / `verify:export-ui` / `npm pack --dry-run` | すべて exit 0（生成物・モデル・シークレットの混入なし） |

既知の限界:

- eval は信頼できるローカル開発者向けの機能。`eval_page` は opaque origin の sandbox iframe、`eval_node` は worker + vm + 明示 allow で隔離するが、`vm` はセキュリティ境界ではなく、許可した能力には制限が無い。公開ネットワークや本番ビルドでは旗を有効にしない
- 生成 story は JSON DSL（`state` / `when` / `bind` / `on`）で状態と操作を書ける。`on` の action は `set` / `toggle` / `navigate` / `copy` / `fetch`（allowlist origin のみ）に限定し、任意 JS は実行しない
- `export_component` / `export_to_files` の `live` は描画済みセルが必要。`static` は StorySpec / StoryMeta から DOM 無しで組み立てるため、live の computed style と完全一致せず、`on` の操作は注記付きで省略される

## Phase 14（2026-12-10）: テスト側の「推測」を書かせない仕組み

通し E2E で出た失敗 4 件（`@generated` 判定より先に許可ルート外で弾かれた / eval の二重 JSON / フィルタ後の古い要素 id / markdown 見出しの文言違い）は、いずれもテストが実装の文言・内部状態・操作順を推測して書いたことが原因だった。Phase 14 は、その推測を書かなくても済むようにするための足場を足す。製品の振る舞い（ツールの返り値・メッセージ・旗の挙動）は変えていない。追加はすべて後方互換で、既存の日本語 `message` はそのまま。

### 1. 安定したエラーコード

失敗理由のコードは `src/core/errors.ts` の `ERROR_CODES` に集約した。テストは文言ではなくこの値で判定する。コードは 3 経路すべてで運ぶ。

| 経路 | コードの場所 |
|---|---|
| MCP ツール結果 | `content`（従来の text）＋ `_meta['storycanvas/code']`。text は不変 |
| dev サーバー REST | レスポンス本文の `code` フィールド（`error` と併存） |
| ページ eval | 結果 JSON の `code`（失敗時）。成功時の形は不変 |

| コード | 意味 | 主な発生源 |
|---|---|---|
| `E_INVALID_ARGUMENT` | 引数の形・必須項目不足 | ツール入力検証、path 未指定 |
| `E_INVALID_BODY` | リクエスト JSON が不正 | REST / agent の body 検証 |
| `E_INVALID_SPEC` | story / component spec の検証失敗 | `validateStorySpec`、TSX 構文検査 |
| `E_UNKNOWN_TOOL` | 未知のツール名 | `dispatch` |
| `E_NOT_FOUND` | 対象（story・mark 等）が無い | story / mark 不在 |
| `E_ELEMENT_NOT_FOUND` | 要素 id が現在の view に無い | `find` 後の再描画、未選択セル |
| `E_OUTSIDE_ROOT` | 許可ルート外・プロジェクト外 | `write-guard`、`..` |
| `E_FORBIDDEN_PATH` | 書込禁止セグメント・symlink | `.git` / `node_modules` 等、symlink |
| `E_FORBIDDEN_ORIGIN` | Origin が許可外 | クロスオリジン要求 |
| `E_ALREADY_EXISTS` | overwrite なしの既存上書き | `write_file`、story 重複 |
| `E_NOT_GENERATED_FILE` | `@generated` 以外への編集 | `edit_generated_file`、TSX 書込 |
| `E_DISABLED` | 旗・機能が無効 | 各 `ALLOW_*` off |
| `E_TIMEOUT` | 時間切れ | eval timeout、results 待ち |
| `E_UNSUPPORTED_PROTOCOL` | ページ protocol 不一致 | 旧 protocol ページ |
| `E_METHOD_NOT_ALLOWED` | HTTP メソッド違い | `POST only` の経路 |
| `E_TOO_LARGE` | 本文・コードが上限超え | 8MB body、64KB eval code 等 |
| `E_UNSUPPORTED_EXT` | 拡張子が扱えない | 書込・撮影の拡張子 |
| `E_UNKNOWN_FORMAT` | export 形式が未登録 | `export_component` |
| `E_NO_PAGE` | ページ（タブ）未接続 | MCP → ページ転送 |
| `E_PAGE_ERROR` | ページ転送・結果取得の失敗 | agent bridge |
| `E_EXECUTION_FAILED` | コード実行そのものの失敗 | eval 例外、model build |
| `E_HTTP_ERROR` | 上記に当てはまらない HTTP 失敗 | フォールバック |
| `E_INTERNAL` | 想定外のサーバー内部エラー | 最終 catch |

HTTP ステータスからのフォールバックは `codeForStatus`（400→`INVALID_ARGUMENT`、404→`NOT_FOUND`、405→`METHOD_NOT_ALLOWED`、409→`ALREADY_EXISTS`、413→`TOO_LARGE`、422→`INVALID_SPEC`、他→`HTTP_ERROR`）。サーバーが明示コードを返した場合はそちらを優先する。

### 2. 共通 E2E キット `scripts/lib/e2e-kit.mjs`

verify スクリプトは実装の細部を直接触らず、このキット越しに操作する。

| 関数 | 役割 |
|---|---|
| `callTool(client, name, args)` | MCP 呼び出し。二重 JSON `{ok, value:"<json>"}` を自動展開し、`{ok, isError, text, json, value, code, ...}` を返す |
| `expectErrorCode(target, 'E_...')` | 失敗とコードを確認。成功した場合・コード違いの場合に期待値と実際値と text を出す |
| `waitFor(fn, {timeout, interval})` | 固定 sleep の代わりに条件をポーリング。最後の値／例外を cause に残す |
| `freshFind(client, query)` | 操作直前に `find` を引き直して stale な id を隠す |
| `withTarget(client, query, fn)` | 最初の一致が出るまで待ち、その要素に対して fn を実行 |
| `withFilter(client, filter, fn)` | フィルタを張って実行し、`finally` で必ず元に戻す |
| `exportText(result, formatId)` | `export_component` の結果から指定形式の本文を取り出す |
| `describeStep(name, fn)` | 失敗時にどのステップのどの期待で落ちたかを `[name]` 付きで報告 |

```js
import { callTool, expectErrorCode, waitFor, withTarget } from './lib/e2e-kit.mjs';

const added = await describeStep('create story', () =>
  callTool(client, 'create_story', { spec, mode: 'json', mount: true })
);
await waitFor(() => callTool(client, 'stories').then((r) => r.json?.stories?.some((s) => s.id === spec.id)));

await withTarget(client, { storyId: spec.id }, async (el) => callTool(client, 'center_cell', { id: el.id }));

await expectErrorCode(
  callTool(client, 'create_story', { spec, mode: 'tsx' }),
  'E_DISABLED'
);
```

### 3. 契約ファイル `contract/tools.json`

`npm run gen:contract` が `mcpToolSpecs()` から `contract/tools.json`（protocol・errorCodes・toolCount・30 tools の name / description / JSON schema）を生成する。`npm run check:contract` は実装との差分（protocol / 件数 / 追加・削除 / schema 変更 / コード表）を表示して exit 1。verify スクリプトはツール数や一覧をハードコードせず、この契約と突き合わせる。生成物はコミット対象で、`npm test` に `check:contract` を含めた。

### 4. テスト衛生チェック `scripts/check-test-hygiene.mjs`

`scripts/verify-*.mjs` と `scripts/lib/*.mjs` を走査し、次の 3 種の「推測」を検出する（`npm run lint:test`、`npm test` に含む）。

| ルール | 検出するもの | 直し方 |
|---|---|---|
| `ja-message-match` | 日本語のエラーメッセージ文字列との比較・`includes`・正規表現一致 | `expectErrorCode` でコード判定にする |
| `raw-sleep` | `setTimeout` / `sleep` による固定待ち | `waitFor` で条件待ちにする |
| `raw-element-id` | `find` を経由しない要素 id リテラル（`'e12'` 等） | `freshFind` / `withTarget` で取得する |

検出例（いずれも 2026-12-10 の E2E 失敗に対応）:

```
scripts/verify-authoring.mjs:118  raw-sleep        await sleep(600);
scripts/verify-authoring.mjs:121  ja-message-match  /1 セル/.test(added.text)
scripts/verify-export-ui.mjs:64   ja-message-match  button.textContent === '生成'
scripts/verify-agent-mcp.mjs:91   raw-element-id    callTool(client, 'center_cell', { id: 'e3' })
```

許可は 3 通り。`scripts/test-hygiene.config.json` にファイル＋ルール＋理由を書く（UI 専用スクリプトの `sleep` など）、行末に `// hygiene-allow: raw-sleep`、ファイル先頭に `// hygiene-allow-file: raw-sleep`。理由の無い許可は書かない。コメントと文字列は走査前にマスクするので、コメント内の日本語や id は誤検出しない。

### 検証（全項目・2026-12-10）

| 検証 | 結果 |
|---|---|
| `tsc` / `build` | exit 0 |
| `check:contract` | `contract: OK（30 tools / protocol 2）` |
| `lint:test` | `test-hygiene: OK（17 ファイル）` |
| `test:unit` | 17 / 17 pass |
| `verify:capabilities` / `verify:authoring` / `verify:dynamic` / `verify:delete` / `verify:eval` / `verify:export` / `verify:export-static` / `verify:session` / `verify:export-ui` / `verify:mcp` / `verify:csf` / `verify:locale` / `verify:drill` / `verify:lod` | すべて exit 0 |

通し E2E で落ちていた 4 箇所は、いずれもコード判定・二重 JSON 展開・`freshFind`・`exportText` に置き換わり、文言や操作順に依存しなくなった。

## Phase 15（2026-12-10）: 仕様上の制限 6 点を設計側で解消する

表層の回避ではなく、DSL・実行モデル・保存形式として直した。既存ツールの name / schema / 順序は変えず、追加は末尾・任意引数だけ。旗の既定 off も維持する。

### 1. 動的 story の DSL とランタイム

JSON story spec に次のキーを追加した。任意 JS は評価せず、許可した形だけを解釈する。

| キー | 意味 |
|---|---|
| `state` | 初期状態（`string` / `number` / `boolean` / `null` のスカラー） |
| `when` | 条件式（`key` / `!key` / `key == literal` / `key != literal`）。偽ならノードを描画しない |
| `bind` | テキストを state に束縛（`bind.key` と任意の `format`） |
| `on` | `click` 等の action。`set` / `toggle` / `navigate` / `copy` / `fetch` のみ |

- ランタイムは `src/stories/specRuntime.tsx` の `RuntimeProvider`。状態はセル内で完結し、ページの storage には書かない
- `fetch` は `STORYCANVAS_ALLOW_ORIGINS` の origin（および同一 origin）だけを GET / POST で許可し、timeout と応答サイズ上限を持つ。`javascript:` URL・任意式・未知 action は `E_INVALID_SPEC` で拒否する
- `mode: "tsx"` は ALLOW_CODE_GEN のときだけ、固定テンプレート（`useState` + イベントハンドラ + `when` 条件）を生成する。生成後も spec と同じ検証を通す
- TSX / CSF の既存 story は従来どおり静的 JSX で、DSL は JSON spec のみ

### 2. DOM 無しで完結する export

`src/export/static.ts` の `StyleResolver`（static 実装）が StorySpec / StoryMeta とテーマトークンから `ExportModel` を組み立てる。10 形式のアダプタは DOM に依存しないため、未描画 story でも全形式を生成できる。

- `export_component` / `export_to_files` に `mode: auto | live | static` を追加（既定 auto）。auto は「キャンバスに描画済みなら live、そうでなければ static」
- `export_to_files` は接続ページが無いとき、サーバー側で `src/stories/generated/<id>.story.json` を読んで static 生成する（`source: server`）。ページが落ちていても 10 秒待たずに完結する
- static は初期状態の `when` / `bind` を反映し、`on` は出力せず注記する。live との差（computed style の近似、操作の欠落）は `notes` に残す
- DOM を必要とするのは live キャプチャ（`[data-sc-key]` と `.sc-frame-content` の computed style）だけで、static 経路は Node でも動く

### 3. 生成 story の削除

`delete_story`（server scope）を追加した。対象は `gen-` で始まる生成 story の `.story.json` / `.story.tsx` のみ。

- `STORYCANVAS_ALLOW_WRITE=1` が必要。既定は `dryRun: true` で対象ファイルを返すだけ
- 手書き story は `E_FORBIDDEN_PATH`、未作成は `E_NOT_FOUND`。パスは `resolveWritePath` を通す
- 削除後は glob ホストを invalidate し、既定で full reload して registry / layout から消す。監査ログにも記録する
- CLI は `delete-story <id> [--write]`（`--write` が無ければ dryRun）

### 4. full reload 後の状態復元

選択・セル編集（`nodeEdits`）・フィルタ（`query` / `tags`）を `sessionStorage` の `storycanvas.session.v2` に退避し、起動時に復元する。

- 同じ origin + pathname（project）・同じ story 集合・同じ URL シグネチャ（`q` / `tags` を除く `mode` / `vrt` / `n` 等）のときだけ復元する。URL に `q` / `tags` がある場合は URL を優先し、`vrt` や `bench` など別の検証 URL へ古いフィルタを持ち込まない
- 壊れた JSON・version 不一致・型不一致は捨てて storage からも削除する。復元待ちの間は保存しない
- 選択は DOM マウント後に `selectKeys` で戻し、対象セルが存在しない場合は諦めてユーザー操作を上書きしない

### 5. eval の隔離

- `eval_page`: `sandbox="allow-scripts"` のみ（same-origin なし）の非表示 iframe で実行する。opaque origin のため親の `document` / `localStorage` / cookie には触れず、CSP（`default-src 'none'` / `connect-src 'none'`）で network も塞ぐ。結果は nonce 付き `postMessage` で返し、timeout 時は iframe を破棄する
- `eval_node`: worker_threads + `vm` コンテキストで実行する（Phase 16 で使い捨て子プロセス + capability API に置換）。既定では `require` / `process` / `fetch` を渡さず、`codeGeneration: { strings: false, wasm: false }` で `Function` / `eval` を塞ぐ。`allow: ["fs" | "net" | "child" | "os" | "process"]` を指定したときだけ該当機能を注入する（`process` は cwd / env / platform 等の限定シム）。worker は 128MB 上限・timeout で terminate する
- 残存リスク: `vm` はセキュリティ境界ではなく、`allow` で渡したホスト機能は制限なく使える。`eval_page` の iframe は CPU を占有するコードを timeout まで走らせられ、メモリ上限はブラウザプロセス側。旗は既定 off のまま

### 6. UI 検証の属性化

Export パネル・Toolbar・Marks パネルに `data-testid` / `data-format` を付けた。`verify-export-ui` は文言・固定 sleep をやめ、属性セレクタと `waitFor` で生成完了を待つ。`scripts/test-hygiene.config.json` から `verify-export-ui` の例外（raw-sleep / ja-message-match）を削除した。

### 検証（2026-12-10）

| 検証 | 結果 |
|---|---|
| `verify:dynamic` | DSL の toggle / when / bind / fetch 表示と不正 action の `E_INVALID_SPEC` |
| `verify:export-static` | 未描画 story から 10 形式が非空、`auto:static` / `source:server` / 初期 `when`・`bind` / handler 無し |
| `verify:delete` | dryRun 非削除、手書き `E_FORBIDDEN_PATH`、削除後の full reload と registry 除去 |
| `verify:session` | full reload 後の selection / filter / query 一致、壊れた JSON の破棄と再保存 |
| `verify:eval` | page 隔離（parent DOM / localStorage / network）、node 既定で require / process / fetch 無し、allow 時の fs、timeout |
| `verify:export-ui` | 10 形式を data-testid / data-format で照合、固定 sleep 無し |
| `verify:kpi` | 全 6 ゲート true（VRT 中央値 7.4 s / DOM 67.4 fps / stress3000 で pending 0・lod 維持 / full reload 後も同一 boot） |

残る制約:

- static export の style はテーマトークン由来の近似で、live の computed style と一致しない（差は notes に記載。Phase 16 で live 済み story は snapshot 再利用に変更）
- TSX / CSF story は `staticSource` を持たないため、明示的な `static` は `E_DISABLED`、`auto` は live のまま（Phase 16 で computed style snapshot により解消）
- ページ能力のキャッシュが古い場合、`export_to_files` が一度だけページ timeout を待つことがある（その後 server fallback。Phase 16 で heartbeat + TTL により解消）
- `vm` / iframe は「事故防止 + 明示許可」の設計で、悪意あるコードに対する完全なサンドボックスではない（Phase 16 でプロセス分離・capability API・permission model・worker モードを追加）

## Phase 16（2026-12-10）: 残存制約 7 件を設計側で解消する

`docs/plans/2026-12-10-residual-constraints.md` の 7 件を、6 → 5 → 3 → 1 → 7 → 2 → 4 の順に実装した。既存 30 MCP ツールの name / schema / 順序は変えず、旗はすべて既定 off のまま。検証はすべて egolite（Chrome 不使用）。

### 1. view / find が内側テキストを返さない（項目 6）

- `nameOf` はセルルート（`canvas.getNodeOf(el) === el` または `data-sc-key` を持つ要素）だけにラベルを返す。子孫が同じ名前を消費しないため、`describe` の depth を 3 → 8 に広げると story の markup まで届く
- `view` の payload は 2,000 ノード / 512 KB / 1 ノード 120 文字で打ち切り、`truncated` と `nodeCount` を返す。黙って切らない
- mark は `targetKey`（セルキー）・`targetPath`（子インデックス列）・`targetRect` を保存し、再読み込み時は id → key + path → rect の順で解決する。どれも一致しなければ点注釈に落とす

検証（`verify:view-text`）: 深いネストの sentinel が `find` で 1 件返り、その id で `add_mark` が成功、`targetKey: demo/locale/actions/light/375/ja`、`targetPath: [0,0,0,1,1,0,1]` が保存され、リロード後に同じ位置へ復元された（payload 98 ノード、truncated なし）。上限と打ち切りは unit（`capView`）で検証。

補足: セルルート以外の name が消えるため、ラベル名で内側要素を探す既存の `find` はセルルート 1 件に集約される（意図した変更）。

### 2. nodeEdits の復元が E2E で未検証（項目 5）

`verify:session` にセル移動を追加した。`move_cell { dx: 120, dy: 60 }` → `__scNodeRects[key]` と `sessionStorage` の `nodeEdits[key].rect` を照合 → フィルタを落として full reload → rect 再適用を照合 → `reset` で空になり元のレイアウトへ戻る、までを 1 本の egolite で通す。

検証: `node-edit:moved / saved / restored / reset` を含む 14 チェックがすべて true。既存の selection / filter / 壊れた JSON の破棄も同時に通る。

### 3. 古いページ能力で export が 10 秒待つ（項目 3）

- ページは 3 秒ごとに heartbeat を送り、server は `updatedAt` から 10 秒（`PAGE_CAPS_TTL_MS`）を超えた能力を `page: null` として返す。古い場合は `pageStale: { clientId, ageMs }` を付ける
- `pagehide` / `beforeunload` で `DELETE /page-capabilities`（`clientId` 一致時のみ）。`bootId` が変わったら以前の能力を破棄する
- `export_to_files` は能力照会を `{ refresh: true }` で行い、runtime の 5 秒キャッシュを迂回する。応答に `pageDecision: "live" | "none" | "timeout"` と `elapsedMs` を追加した

検証（`verify:export-stale`）: タブ正常終了の直後に `source: server` / `pageDecision: none` / 3 ms。heartbeat 停止後は TTL 経過（診断 `ageMs: 10405`）で `page: null`。生きているページの連続 export はすべて live のまま。

### 4. static の computed style が live と一致しない（項目 1）

live キャプチャ結果を保存し、ページが無いときはそれを static として再利用する方式を採った（Node で CSS カスケードを解く案とヘッドレスブラウザ案は不採用）。

- 保存先: `.storycanvas/export-snapshots/v1/<storyId>/<variant>__<theme>__<width>__<locale>.json`（`<storyId>` は `glisse/button` のようなセグメントをそのままディレクトリにする）
- fingerprint: ストーリーソースの hash + `src/styles/app.css` + glisse のバージョン + `CAPTURE_PROPS` + schema + UA メジャー + viewport + 軸。読み出しのたびに作り直し、不一致は `invalid` として捨てる
- 解決順: valid な snapshot → JSON spec の static → `E_DISABLED`。`mode: "static"` の明示時も同じで、ページが開いていても live DOM には落ちない
- 上限: 1 variant 256 KB / 1 story 2 MB / 全体 32 MB。超えたら保存全体を拒否し（413 `E_TOO_LARGE`）、既存の valid な snapshot を残す。切り詰めない
- 書き込みは一時ファイル + rename。`STORYCANVAS_ALLOW_WRITE=1` が無いときはプロセス内メモリだけに持つ
- story ID は `/` 区切りを許す共通検証（`src/export/storyId.ts`）を server ルート・snapshot 正規化・書き出し先で共有する。`..`・空セグメント・記号は拒否する

検証（`verify:export-snapshot`）: 生成 TSX story で live export 10 形式 → snapshot 2/2 保存 → live と snapshot のツリー一致 → ページ終了後の `export_to_files` が `source: server` / `mode: static` / 10 形式 / 12 ms、live と同一バイト列。実 story でも `glisse/checkbox`（TSX）と `csf/csf-glass-button`（CSF）が 4/4 保存、11 ファイルがバイト一致（11–19 ms）。ソース変更・`app.css` 変更で `invalid` になり `E_DISABLED`、戻すと再び valid。256 KB 超の POST は 413 で既存 snapshot は健在。

### 5. TSX / CSF の staticSource 不在（項目 2）

項目 1 の snapshot を TSX / CSF にも適用した。一度でも live export した story は、ページが無くても 10 形式を exact static で返す。未描画の TSX / CSF は `E_DISABLED`（メッセージで live export を促す）、存在しない id は 404 `E_NOT_FOUND` と区別する。

SSR（`react-dom/server` + 子プロセス）は実装していない。今回の完了条件（一度描画した後の static）は snapshot で満たせ、未描画 TSX の prerender は純 React 判定が一般化できず、新しいコード実行経路を増やすため。必要になった時点で、作者 opt-in のマーカーと子プロセス実行をセットで足す（プラン B）。

検証（`verify:export-static`）: JSON story の 10 形式、初期 `when` / `bind`、handler 非出力、存在しない id → `E_NOT_FOUND`、未描画 TSX → `E_DISABLED` を確認。

### 6. eval が hard sandbox ではない / eval_page が CPU を占有する（項目 4）

`eval_node`:

- 使い捨ての子プロセス（`scripts/eval-node-worker.mjs`）で実行し、timeout は SIGKILL。プロセスは再利用しない
- ホスト API は生 module ではなく capability だけを渡す。`fs` は読み取り専用（1 回 1 MB・100 回、`realpath` 後に許可ルート内のみ）、`fsWrite` は `STORYCANVAS_ALLOW_WRITE=1` のときだけ（1 MB・20 回）、`net` は許可 origin のみ（1 MB・10 回・10 秒）、`os` は読み取りのみ、`process` は限定シム。`child` は廃止し `E_DISABLED`
- 子プロセスは Node の permission model（`--permission --allow-fs-read` 等）を実行時検出して併用する。無い Node では capability 制限 + kill のみ
- stdout 512 KB / stderr 8 KB、128 MB、同時 1 実行（single-flight）。env は最小、cwd はプロジェクトルート

`eval_page`:

- 既定は従来の sandbox iframe（`allow-scripts` のみ、opaque origin、CSP で network 遮断）
- `STORYCANVAS_EVAL_PAGE_MODE=worker` で Blob Worker 実行に切り替える。CSP に `worker-src blob:` を追加し、timeout は `terminate()` で Worker を止める。iframe 側は即座に応答を返せる

破壊的変更（旗は既定 off）:

- `allow: ["fs"]` の意味が「生 `fs` の注入」から「読み取り専用の制限 API」に変わった。既存の eval スクリプトが書き込みや任意パス読み取りをしていた場合は失敗する。エラーメッセージで `fsWrite` と許可ルートを案内する
- `allow: ["child"]` は廃止。`allow` に含めると移行メッセージ付きの `E_DISABLED` を返す
- `mode` 省略時の `eval_page` の出力形式は不変

検証（`verify:eval`）: parent DOM / localStorage / network の遮断、`fs` のルート外読み取り拒否、1 MB / 回数上限、書き込みの許可・拒否、`child` / 未許可 `net` の拒否、無限ループの timeout とプロセス消滅、メモリ確保失敗が子プロセスだけを落とすこと、worker モードの timeout 後も `describe_canvas` が即応（1 ms）することを確認。旗 off の 403 も不変。

### 7. KPI の VRT がホスト負荷で揺れる（項目 7）

- VRT は warmup 1 回を捨て、計測 5 標本の中央値で判定する（既定。`--quick` は開発用に 3 標本）。全標本の `baselineMs` / `settleMs` / `afterMs` / `diffMs` / `samples` と、標本ごとの `load1` / コア数 / `environment` を JSON に残す
- 実行開始時の load average がコア数の 70% を超える実行は `status: "inconclusive"`（合格にも失敗にもしない）。機能ゲート（filmstrip / baseline / HMR）は常に判定する
- 閾値 10 秒は変えていない。VRT の同時度引上げ（snapshot 並列 8、12 サンプルの toBlob 並列化）は測定安定化の一部として行った

実測（10 コア、5 標本中央値、warmup 除外）:

| 実行 | VRT 中央値 | DOM 中央値 | 開始時 load | 標本中の contended | status |
|---|---|---|---|---|---|
| 1 | 6,771 ms | 64.1 fps | 5.50（ratio 0.55） | 0/5 | pass |
| 2 | 5,667 ms | 63.1 fps | 4.51（ratio 0.45） | 1/5 | pass |
| 3b | 6,943 ms | 44.3 fps | 5.30（ratio 0.53） | 3/5 | fail（DOM 60fps のみ） |
| 4 | 6,647 ms | 45.8 fps | 6.21（ratio 0.62） | 2/5 | fail（DOM 60fps / filmstrip heap） |

VRT は 4 回とも 10 秒未満で、項目 7 の完了条件を満たした。3b と 4 は実行開始後に `mediaanalysisd`（CPU 270%、5 時間以上継続）の負荷が乗り、DOM の標本が 44–46 fps まで落ちて既存の `dom60fps` ゲートが未達になった。4 では filmstrip heap も同時に未達。開始時点は quiet 判定のため `inconclusive` にはならず、閾値もコードも変えずに fail として残した。静かな環境での再実行が必要（下記「既知の制約」）。

### 検証まとめ（2026-12-10）

| ゲート | 結果 |
|---|---|
| `tsc --noEmit` / `build` | pass（bundle size 警告のみ） |
| unit / `check:contract` / `lint:test` | 33 pass / 30 tools protocol 2 / 20 ファイル |
| `verify:view-text` | sentinel の発見・mark の key/path 保存と復元 |
| `verify:session` | nodeEdits の move / save / reload / reset を含む 14 チェック |
| `verify:export-stale` | 終了直後 3 ms で server、TTL 10.4 s |
| `verify:export-snapshot` | 上記（JSON 生成 story + 実 TSX / CSF、バイト一致） |
| `verify:export-static` | 10 形式、404 と 422 の区別、未描画 TSX の `E_DISABLED` |
| `verify:eval` | 子プロセス + capability + worker モードの拒否系・kill 系 |
| `verify:export` / `export-ui` / `delete` / `csf` / `locale` / `dynamic` / `mcp` / `capabilities` / `authoring` / `lod` / `drill` | pass |
| `verify:kpi` | VRT 4 回とも合格。DOM 60fps は実行 3b / 4 のみ環境負荷で未達 |
| `npm pack --dry-run` | 生成物・モデル・シークレットなし |

### 残る制約

- `eval_node` の capability API と permission model は defense-in-depth で、`vm` 脱出時の影響をゼロにはしない。`allow` で渡した機能は制限内で自由に使える。旗は既定 off
- `eval_page` の既定 `dom` モードは、無限ループ中にメインスレッドが塞がる残余リスクが残る。CPU を確実に解放するには `STORYCANVAS_EVAL_PAGE_MODE=worker`
- snapshot は live で描画できた variant だけを保存する。animated variant のようにページ側にセルが無いものは保存対象外で、live export の notes に「セルが描画されていません」と出る
- KPI の DOM 60fps は、実行中の対象外プロセス負荷までは `inconclusive` に反映しない（判定は開始時の load のみ）。負荷が高い環境では再実行が必要

## Storybook v8 パリティ（Phase 1: story model foundation）

Storybook v8 本家のコア機能は `docs/plans/2026-12-11-storybook-parity.md` に 50 項目で棚卸しし、
依存順の Phase 1–10 に分けた。Phase 1 は表示モデルの土台を実装する。

- `.storybook/preview.tsx` の preview 注釈（args / argTypes / parameters / globals / globalTypes /
  initialGlobals / decorators / loaders / play / lifecycle）を読み込み、meta / variant と深いマージで合成する。
- 合成順は parameters が preview < meta < variant、args が argTypes 既定値 < preview < meta <
  variant < runtime、globals が globalTypes 既定値 < initialGlobals < preview < runtime < meta <
  variant。theme / width / locale の軸は最後に強制する。
- `useArgs` / `useGlobals` / `useParameter` / `useStoryContext` と `storybook/preview-api` の最小互換。
  runtime store は `useSyncExternalStore` で、更新は即時に再描画と URL に反映する。
- story index（`slug(title)--slug(variant)`）と URL `path` / `args` / `globals`。deep link は一致する
  story だけを表示し、不明な path は警告して全体表示に戻す。
- CSF / native / generated JSON / AI extra の全経路を同じ合成規則と decorator 適用に統一した。
  decorator は preview → meta → variant の順に外側から適用する。

検証（2026-12-11・ego lite）: `verify:storybook` 合格（deep link 4 インスタンス、args の DOM 反映、
globals の URL 優先、再読込後の initialGlobals、runtime counter の setArgs と click、CSF 40 インスタンス /
16 decorator、index 86 件一意、console error 0 / 4xx 0）。既存の `verify:csf` 40 / 16、
`verify:locale` 16 / 44、`verify:*` 一式、KPI 6 ゲート（VRT 中央値 9,626 ms / DOM 66.0 fps）も合格。
証拠は `../GPUStory-verify/phase1/`。

## Storybook v8 パリティ（Phase 2: manager navigation）

Phase 2 は story を選ぶ manager 側の導線を実装する。

- 左サイドバーは title の `/` で階層化し、検索（title / name / id / tags）、tag 絞り込み、
  A–Z / 定義順のソート、グループ折りたたみ、最近見たもの（最大 8 件）を持つ。状態は
  `localStorage`（`storycanvas.sidebar.v1`）と URL `nav=0` に保存する。
- 定義順は ESM namespace のキー順では取れないため、CSF のソースから export の出現順を読む。
  variant の index 順とサイドバー表示が Storybook の indexer と同じ定義順になる。
- フォーカスバーは title / name、位置 / 総数、前後移動、copy link、remount、解除を提供する。
  remount は NodeView の key を進めて実際に再マウントする。
- `/` はサイドバー検索へフォーカスし、`j` / `k` で前後、`Enter` で検索結果の先頭、`?` で
  ショートカット一覧を開く。キャンバス側のセル検索はツールバーの入力欄から使う。
- `add_story_variant` は書き込み後に Vite の full reload を明示送信する。authoring 検証は
  reload を sentinel で待ち、ページ側 longpoll より長いタイムアウトで registry を観測する。

検証（2026-12-11・ego lite）: `verify:nav` 合格（86 stories / 22 groups、検索、defined 順、
copy link、remount、キーボード、reload 復元、`nav=0`、console error 0 / 4xx 0）。
`verify:authoring` は 15 checks を連続実行でも安定して合格。`verify:mcp`、`verify:storybook`、
`verify:csf`（40 / 16）、`verify:locale`（16 / 44）を含む既存の `verify:*` と KPI も合格。
証拠は `../GPUStory-verify/phase2/`。

## Storybook v8 パリティ（Phase 3: Controls + Actions）

Phase 3 は args と action を操作するパネルを実装する。

- argTypes から boolean / number / range / text / select / multi-select / radio /
  inline-radio / check / inline-check / color / date / object / file の 14 種の control を生成する。
  `if`（`arg` / `global` × `truthy` / `eq` / `neq` / `exists`）、`table.category` /
  `table.disable` / `table.defaultValue.summary`、`options` / `labels` / `mapping` を扱う。
- 編集は runtime 経由で同じ story の全セルと URL に即時反映する。URL の `args=` は既定値ではなく
  編集された override だけを載せる（Storybook の深リンクと同じ意味）。Date はローカル
  `YYYY-MM-DD` で往復し、UTC 変換による日付ずれを避ける。
- story 単位の per-key reset と全 reset、Controls を持たない story、壊れた JSON の入力エラー表示。
- `storybook/test` の `fn()`、`argTypes.action`、`parameters.actions.argTypesRegex`、
  `parameters.actions.disable`。story 単位のログ（最大 200 件）と Clear、Controls / Actions の
  常設タブ、`a` ショートカット。`fn()` を自動 instrument しても 1 回の呼び出しは 1 件だけ記録する。
- `storybook/test` は Vite / tsconfig の alias で `src/stories/testApi.ts` に解決する。

検証（2026-12-11・ego lite）: `verify:controls` 合格（14 種の control、`if` / `table`、
per-key / 全 reset、no-controls、action ログと Clear、`a`、URL 復元、deep link 上書き、
console error 0 / 4xx 0）。既存の `verify:*` 20 スイート（`verify:csf` 44 / decorator 16、
`verify:locale` 16 / 44、`verify:storybook`、`verify:nav` を含む）は合格。KPI は VRT 中央値
5,688 ms で合格、DOM 中央値 56.0 fps で 60 fps に未達（開始時 load と WindowServer /
画面キャプチャの競合。閾値は据え置き）。
証拠は `../GPUStory-verify/phase3/`。

## Storybook v8 パリティ（Phase 4: toolbar globals）

Phase 4 は toolbar から viewport、背景、measure、outline、UI theme、zoom を操作する。

- `globalTypes[key].toolbar.items` を汎用メニューとして描画し、viewport プリセット 4 種
  （回転で幅と高さを入れ替え）、背景（色 / 画像 URL / grid）、measure の寸法バッジ、outline、
  UI theme（system / light / dark）、zoom 50〜200%、fullscreen を追加した。
- グローバルは URL `globals=` に上書き分だけ載せ、UI theme と zoom は `localStorage` に保存する。
  UI theme は `html.dark` と `color-scheme`、キャンバス背景に反映する。
- 検証用に `data-viewport` / `data-viewport-rotated` / `data-backgrounds` / `data-measure` /
  `data-outline` / `data-zoom` と `window.__scToolbar` を公開する。

検証（2026-12-11・ego lite）: `verify:toolbar` 合格（viewport 4 プリセットと rotate、背景色 /
画像 / grid、measure、outline、UI theme 3 値と `html.dark`、zoom 150%、URL 復元、
console error 0 / 4xx 0。fullscreen はブラウザ権限依存のため API の存在まで）。`verify:*`
21 スイートと unit 64 tests も合格。KPI は **fail**（VRT 中央値 12,923 ms、DOM 中央値
57.0 fps）。開始時 load 3.6〜4.9 / 10 でも再現し、実行中は WindowServer / VCam / Qoder /
ego renderer が併走していたためホストの GPU・画面キャプチャ競合と判断した。閾値・テスト・
製品挙動は変えていない。証拠は `../GPUStory-verify/phase4/`。

## Storybook v8 パリティ（Phase 5: interactions / lifecycle）

Phase 5 は loaders / play / beforeEach / afterEach と Interactions パネルを実装する。

- preview / meta / story の loaders / beforeEach / afterEach を順に連結し、play は最寄りの定義を使う。
  loader の戻り値は `loaded` として render と play の context に渡し、`useLoaderData` で読める。
- セル単位の実行 store が run、phase、step、loaded、error を保持する。`step()` は入れ子の深さを
  保って running → done / error を記録し、play は直列化して step の記録先を混ぜない。
- `storybook/test` に `expect`（基本 / asymmetric / spy / Promise）、`step`、`userEvent`、
  `within` / `screen`、`fireEvent`、`waitFor`、`spyOn` を追加依存なしで実装した。
  play には `loaded`、`canvasElement`、`canvas`、`userEvent`、`expect`、`fireEvent`、
  `waitFor` を渡す。
- Interactions タブはフォーカス story の run と step を表示し、Clear で消去する。
  URL `panel=interactions` で復元し、`window.__scInteractions` に entries と clear を公開する。
- loader 失敗はセル内のエラー表示、play 失敗は Interactions の error と step に残し、
  story の描画は維持する。lifecycle を持たない story は従来のレンダリング経路のまま。
- demo は loader + play の成功、途中で失敗する play、beforeEach → play → afterEach の順序を
  再現する 3 story。`verify:interactions` と unit 2 スイートを追加した。

検証（2026-12-11・ego lite）: `verify:interactions` 合格（loader の値の描画、play 成功の step、
step 失敗の error 表示、beforeEach → play → afterEach の順序、Clear、URL 復元、
console error 0 / 4xx 0）。`verify:*` 22 スイートと unit 76 tests も合格。CSF 行列の期待値は
44 → 47 に更新した（interactions demo 3 story。Storybook も preview の stories glob に含まれる
全 CSF を index に載せるためで、製品挙動は変えていない）。KPI は **fail**（静穏開始の
再測 2 回で VRT 中央値 10,586 / 11,161 ms、DOM 中央値 59.5 / 57.3 fps。開始時 load 3.7〜4.0 / 10
の quiet 判定でも未達。機能ゲートはすべて pass）。閾値と製品挙動は据え置き。
証拠は `../GPUStory-verify/phase5/`。

## Storybook v8 パリティ（Phase 6: Docs）

Phase 6 は autodocs、DocsPage、Doc blocks、MDX、react-docgen を実装する。

- docs は story と同じ index のエントリ（`type: 'docs'`）として sidebar・前後移動・件数・
  URL に載せる。`tags: ['autodocs']` か `parameters.docs.autodocs` の meta から
  `<slug>--docs` の autodocs を作り、`.docs.mdx` の frontmatter `title` / `of` から MDX
  エントリを作る。同じ id は MDX が autodocs を上書きする。
- URL は Storybook と同じ `?path=/docs/<id>`。docs フォーカス時は CanvasStage と panel dock の
  代わりに DocsPage を描画し、story の既存レンダリング経路と性能は変えない。
- blocks は Meta / Title / Subtitle / Description / Primary / Stories / Canvas / Story / Source /
  Controls / ColorPalette / IconGallery。Canvas は preview / runtime / args を合成して描画し、
  lifecycle を持つ story は loader / play ごと実行する。Source は実ファイルの export を切り出す。
  Controls は docgen の props 表と ControlsPanel を併記する。
- MDX は `@mdx-js/mdx` を動的 import し、ブラウザ内で `evaluate` する。`@storybook/blocks` と
  相対 import 行は取り除き、block は `components` prop で渡す。実行時 MDX は import 識別子を
  解決できないため、block の参照は `of="CSF/Status Badge"` のような文字列で書く
  （Storybook の MDX は import した識別子を渡せる。この差分は既知の制約）。
- react-docgen 8 は Vite 仮想モジュール `virtual:sc-docgen` として提供する。src 配下の tsx を
  mtime キャッシュで解析し、props が空のコンポーネントも名前だけ登録する。
- デモは `Status Badge` の autodocs と `Badge Docs` の MDX ページ。`verify:docs` と
  unit 2 スイート、`window.__scDocs` / `__scDocsIndex` を追加した。

検証（2026-12-11・ego lite）: `verify:docs` 合格（autodocs の title / canvas / Controls /
Source / docgen、MDX の 6 見出しと Canvas + Stories、Source の一致、ColorPalette / IconGallery、
`/docs/<id>` の URL と deep link 再読込、sidebar から story へ復帰、console error 0 / 4xx 0）。
`verify:*` 23 スイートと unit 86 tests も合格。KPI は **fail**（静穏開始で VRT 中央値
10,997 ms、DOM 中央値 59.8 fps。開始時 load 3.11/10、終了時 4.23/10 で quiet 判定。機能ゲートは
すべて pass。閾値と製品挙動は据え置き）。管理画面の絞り込み期待値は 4 → 5 に更新した
（autodocs の Docs エントリが index と sidebar に載るため。Storybook も docs エントリを index に
含める）。製品の絞り込み・件数・並びは変えていない。
証拠は `../GPUStory-verify/phase6/`。

## Storybook v8 パリティ（Phase 7: addon API）

Phase 7 は Storybook の addon API と highlight 連携を実装する。

- manager-api 相当の `addons.register` / `add` / `getChannel` / `addDecorator` /
  `addParameters` と `types`、`getElements`、`experimental_getRegisteredAddons` を追加した。
  登録の変化は revision を進め、`useSyncExternalStore` で App の preview と panel に反映する。
- panel / tool / decorator / parameters / annotation transform を 1 つのスナップショットへ畳み、
  panel タブは既存の Controls / Actions / Interactions と同じ列に `addon:` URL で並べる。
  preset（`addons[].id` / `panel` / `parameters`）も addon へ変換し、解決できない npm 名は
  skipped として残す。
- `useAddonState` は Storybook と同じ key で panel を閉じても値を保持し、`useChannel` /
  `useStorybookState` / `setManagerActions` の selectStory を提供する。
- addon-highlight と同じ `storybook/highlight/add|remove|reset` を購読して
  `.storybook-highlight` を付ける。demo addon の panel / tool / decorator / parameters と、
  preset 変換を検証する panel を同梱した。
- `window.__scAddons` に registered / panels / tools / parameters / decorators / skipped / emit を
  公開し、`verify:addons` と unit 4 tests を追加した。

検証（2026-12-11・ego lite）: `verify:addons` 合格（登録 2 種、panel 2 種と tool、parameters /
preset の合成、decorator、npm 名の skipped、`panel=addon:` の URL、useAddonState の保持、
highlight の show / channel add / remove / reset、console error 0 / 4xx 0）。`verify:*`
24 スイートと unit 90 tests も合格。KPI は **fail**（VRT 中央値 11,696 ms、DOM 中央値 55.9 fps、機能ゲートは pass）。
証拠は `../GPUStory-verify/phase7/`。

## Storybook v8 パリティ（Phase 8: Accessibility）

Phase 8 は axe-core による Accessibility パネルを addon として実装する。

- `parameters.a11y` の `disable` / `manual` / `config` を解釈し、story 単位で axe を実行する。
  report は engine / tests / passes / incomplete / violations（rule id / impact / help /
  helpUrl / node target と html）として保持し、`useSyncExternalStore` でパネルへ反映する。
- Accessibility タブは Run / Clear と違反一覧を持ち、違反ノードを押すと highlight addon の
  `storybook/highlight/add` で対象を強調する。`window.__scA11y` に run / state / clear を公開。
- axe は動的 import で別チャンクに分離し、ブラウザでのみ実行する。GPU モードは canvas 描画の
  ため DOM を `content-visibility: hidden` で保ち、axe の対象にならない。この場合は
  「違反 0」と誤表示せず、`?mode=dom` を案内するエラーを出す（DOM モードが axe の対象）。
- demo story（`demo/a11y`）は違反あり / クリーン / disable / manual の 4 variant を持つ。

検証（2026-12-11・ego lite）: `verify:a11y` 合格（DOM モードで image-alt と button-name /
label、違反ノードの highlight、クリーン 0 件、disable / manual、GPU モードの制約エラー、
console error 0 / 4xx 0）。unit 92 tests / lint 28 files、`verify:*` 25 スイートも合格。
KPI は **fail**（VRT 中央値 11,308 ms、DOM 中央値 57.6 fps、機能ゲートは pass）。
証拠は `../GPUStory-verify/phase8/`。

## Storybook v8 パリティ（Phase 9: 静的ビルドと composition）

Phase 9 は `.storybook/main.ts`、静的 index.json、base path、SPA fallback、composition を実装する。

- `.storybook/main.ts` の `stories` / `staticDirs` / `refs` / `docs.autodocs` / `base` /
  `viteFinal` を dev と build の唯一の設定源にした。glob は root 相対へ直してから
  `virtual:sc-main-config` / `virtual:sc-story-files` として配り、native と CSF を振り分ける。
- dev は `${base}index.json` をブラウザなしの SSR で生成し、`staticDirs` を base 直下に配る。
  `index.json` は v5 形式で、stories と docs を同じ entries に持つ。
- `build:storybook` は `vite build` → SSR の `index.json` → staticDirs のコピー →
  `404.html`（SPA fallback）を実行し、`--base` / `--out` を受ける。`index.html` の asset URL は
  設定した base を参照する。
- composition は main config の refs と `?refs=<url>[,<url>]` の一時 ref を読み、
  `${url}/index.json` を平坦化して sidebar の Refs に `target=_blank` で並べる。
  `getStoryHrefs` 相当（story / iframe / docs）は base path を保った URL を返す。
- dev 専用機能は dev server の存在で切り替える。dev では transformIndexHtml が
  `window.__STORYCANVAS_DEV_SERVER__` を注入し、静的ビルドでは注入されない。agent bridge は
  静的ビルドで publish / poll を自己停止し、baseline 一覧は VRT を開いたときにだけ取得する。
  画像 asset は `import.meta.env.BASE_URL` 基準で参照する。
- `window.__scRefs` / `__scRefErrors` / `__scGetStoryHrefs` / `__scMainConfig` を公開し、
  `verify:build` / `verify:refs` と unit 4 tests を追加した。

検証（2026-12-11・ego lite）: `verify:build` 合格（静的 index が dev と同じ 97 stories / 2 docs、
`/sb/` の deep link で 1 story / 1 variant / 4 インスタンス、base 反映、404 = index、
staticDirs のコピー、0 error / 0 4xx）。`verify:refs` 合格（dev の `/index.json` が v5 で
stories 97 / docs 2、ref 99 件の解決、sidebar の参照リンク 99 件が `target=_blank`、
`getStoryHrefs` の base、0 error / 0 4xx）。`verify:*` 27 スイートと unit 96 tests も合格。
KPI は **fail**（VRT 中央値 12,245 ms、DOM 中央値 57.8 fps、filmstrip heap +23 MB。
baseline HTTP / HMR / filmstrip frames は pass。開始時 load 5.4/10、終了時 5.94/10 で quiet 判定。
閾値と製品挙動は据え置き）。証拠は `../GPUStory-verify/phase9/`。

## Storybook v8 パリティ（Phase 10: portable stories と preview API）

Phase 10 は portable stories と preview API を実装する。

- `composeStory` / `composeStories`（`src/stories/portable.ts`）は meta と variant から
  args（argType default < preview < meta < variant < runtime）・parameters（deep merge）・
  globals（theme / width / locale の軸を含む）を合成し、decorator を適用した render と
  StoryContext を返す。`window.__scComposeStories` として公開する。
- preview API に `setStories` / `getStoryContext` を追加した。後者は先頭 variant を
  matrix と同じ経路（expandVariant + preview annotations）で展開し、`onGetStoryContext`
  フックを通して context を返す。
- `onStoryRender` / `awaitStoryVisible` は描画セルからの通知（`StoryRenderReporter`）で
  story の可視を記録し、未描画なら timeout で false を返す（Promise を残さない）。
  `window.__scPreviewApi` に一式を公開する。
- `verify:preview-api` と unit 2 tests を追加し、375×740 で横スクロールが出ないこと、
  ショートカット一覧が viewport 内に収まることを確認する。

検証（2026-12-11・ego lite）: `verify:preview-api` 合格（27 stories の compose、secondary の
id / args / theme、`getStoryContext` の id と theme、`onGetStoryContext`、focus 変更での
`onStoryRender`、`setStories` 再設定でインスタンス数維持、375×740 で scrollWidth 375、
ダイアログ 327×282 が viewport 内、console error 0 / 4xx 0）。`verify:*` 28 スイートと
unit 98 tests も合格。KPI は **fail**（VRT 中央値 11,564 ms、DOM 中央値 56.1 fps、
filmstrip heap +17 MB。baseline / HMR / frames は pass。開始時 load 6.7/10、終了時 4.31/10 で
quiet 判定。閾値と製品挙動は据え置き）。証拠は `../GPUStory-verify/phase10/`。

## 既知の制約

外部要因または上流の挙動によるもので、このリポジトリの実装では解消できないもの。

- **glisse のアイドル CPU**: glisse コンポーネントはインスタンス毎の rAF / ResizeObserver を持つ。gpucanvas のパーク（`content-visibility:hidden`）と組み合わせるとジオメトリ変化がフィードバックループになり、数百インスタンスでアイドル時も CPU を消費する（実測: 192 glisse インスタンスありで renderer ~110%、stress のみで ~18%／uncapped rAF 環境）。`?lod=1` の合成プレースホルダは overview で全 glisse を unmount するため idle 4.5% まで下がるが、overview はスケルトン近似になる。KPI のキャンバス性能は stress のみの系列でも併記する
- **DOM snapshot の忠実度**: SnapDOM（foreignObject）は liquid glass の blend / 屈折を完全再現しない。DOM モードの VRT は参考値
- **gpucanvas の API 変動**: v0.7 で API 変動の可能性あり。アダプタ層以外から gpucanvas を import しないこと
- **実 LLM との疎通は未検証**: AI 連動はモック経路（`/status` が `{configured:false, mock:true}`）でのみ検証した。実 API での動作確認には `.env` 設定後の再検証が必要（Phase 10 の「未検証と必要な設定」を参照）

## 仕様判断（制約ではない）

意図してこの設計を選んでいるもの。変更するには理由の再検討が必要。

- **filmstrip は gpucanvas `recordFilmstrip` を使わず固定間隔キャプチャ**: upstream 実装は MutationObserver の沈黙（settleMs）で frame を確定するが、glisse が属性を連続更新するため沈黙がほぼ来ず frames=1 に張り付く。`useFilmstrip` は 500ms 間隔で `canvas.snapshot(scale 0.25)` を直接取得（max 30、in-flight 1本）。upstream の settle 判定が glisse と相性が悪いことが理由
- **トップレイヤーはセルスコープで実装**: `showModal()`・Popover API・`document.body` への portal はブラウザのトップレイヤー／ボディ側に出てノード部分木の外になり、snapshot（ノード単位ラスタライズ）に写らない。`StoryPortal` + `CellDialog` / `CellSheet` / `CellPopover`（`absolute`）でエミュレートし snapshot・VRT の対象にした。第三者コンポーネントの body portal を使う場合は `container` をセル内ホストへ差し替える。`position: fixed` は gpucanvas の仕様どおりノード基準になる
- **モード切替は再マウント**: `<GpuCanvas>` の options は生成時固定のため `key` 再マウントで切替。カメラは復元するがコンポーネント状態はリセットされる
- **編集は story args へ書き戻さない**: 編集結果は UI 状態として持ち、インスタンスキー単位で `localStorage` に保存する。story の定義（コード）を編集で汚さない方針。Toolbar「Reset」で全消去できる
- **指紋が一致しない編集は保存側でも捨てる**: 構造指紋（`tagName\|子数\|先頭 4 子の tag\|textLength`）が一致しない要素への適用は誤適用になるため、適用時に破棄して store からも外す。自動移行は行わない
- **v1 store は移行せず破棄**: `storycanvas.edits.v1` は指紋を持たず検証できないため、読み込み時に削除する。誤適用を防ぐことを優先した
- **セル枠と内容の混在選択は扱わない**: `clampTransform` は全レイヤー同一スコープのときだけクランプし、混在時は何もしない。スコープごとに操作モデルが違う（セル = キャンバス bounds、内容 = セル body 内）ため
- **AI キーは dev サーバー側だけが読む**: ブラウザが受け取るのは `/__storycanvas/ai/status` の `{configured, mock, baseUrl, model}` だけ。キーはバンドルにも localStorage にも入らない
- **AI は操作専用**: キャンバスの移動・フォーカス・追加・フィルタ・注釈だけをツールに持ち、story の生成やコードの編集はしない。生成経路（`generate_story` / `PluginActions.writeStory` / `/__storycanvas/ai/story`）は持たず、`PluginActions` にもファイル書き込み API を公開しない。コンポーネント書き出し（`src/export/`）は UI が生成したテキストを Blob でダウンロードするだけで、サーバーや story には書き込まない
- **PR 投稿は gh CLI 経由**: トークンを発行・保持せず、既存の gh 認証をそのまま使う。shell を介さない spawn で `gh pr comment` を呼び、dryRun と失敗時は投稿せず下書きを返す
