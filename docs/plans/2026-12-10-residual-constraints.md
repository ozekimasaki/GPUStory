# 残存制約 7 件の実装プラン

対象: GPUStory / StoryCanvas。コード・設定は変更せず、実装方針だけをまとめる。
記載した行番号は 2026-12-10 時点の `main`（`a29e10c`）に対応する。

## 優先順位と推奨実装順

| 優先 | 項目 | 規模 | 先に必要なもの | 理由 |
|---|---|---|---|---|
| P0 | 6. view / find が内側テキストを返さない | S〜M | なし | 既存の読み取り・注釈機能が実質使えない不具合。修正範囲が小さく効果が即座に出る |
| P0 | 5. nodeEdits の E2E がない | S | なし | 実装済みの復元経路が無検証。回帰検出の穴 |
| P1 | 3. 古いページ能力で 10 秒待つ | S | なし | 日常操作の待ち時間。設計が小さく閉じられる |
| P1 | 1. static の computed style 不一致 | M | 3 の完了が望ましい（待ち時間の計測に必要） | 「一度描画したら exact static」を成立させる中核 |
| P1 | 7. KPI VRT の揺れ | S | なし | ゲートの信頼性。アプリ変更なしで改善できる |
| P2 | 2. TSX / CSF の static | M | 1 の方式決定 | 1 のスナップショットで大半が解決。SSR は未描画時だけの追加策 |
| P2 | 4. eval の機能制限とプロセス分離 | L | なし（独立） | 影響が大きく、設計・検証・移行のコストが最大。旗は既定 off のため緊急度は下げられる |

推奨実装順: **6 → 5 → 3 → 1 → 7 → 2 → 4**。
1 と 7、5 と 3 は並行可能。2 は 1 のスナップショットで要件を満たせるなら実装しない判断も可取る。

---

## 1. static export のスタイルが live の computed style と一致しない

### 原因（特定済み）

- `src/export/static.ts` の `buildStaticExportModel` は `staticSource` の markup だけを入力にし、`TOKENS`（同 54–75 行）とタグ別の固定スタイル `nodeStyles`（同 107–185 行）で見た目を作る。クラス名・プロジェクト CSS・カスケード・継承の実計算は一切使わない。
- 実測値を持つのは `src/export/capture.ts` の `captureStyles`（125–145 行）だけで、これは描画済み DOM の `getComputedStyle` を差分圧縮して `ExportNode.styles` に入れる。static 経路はこの値を持たない。
- サーバー側 `/export/static`（`vite/workspace.ts` 505–522 行）は `src/stories/generated/<id>.story.json` しか読まず、過去の live 結果を保存・再利用する場所がない。
- したがって差は「近似の精度不足」ではなく、**live の計算結果を保存する経路が存在しない**ことが原因。

### 解決案

**A. computed style スナップショットを保存し、static で再利用する（採用）**

1 回の live export で得た `ExportModel` のツリー（すでに computed style を含む）をストーリー単位・軸単位で保存し、ページが無いときはそれを static として返す。CSS を Node で再計算するのではなく、実測値をそのまま使う。

- 保存先: `.storycanvas/export-snapshots/v1/<storyId>/<variantId>__<theme>__<width>__<locale>.json`（`.storycanvas/` は既に `.gitignore` 済み）
- 保存形式: `{ schema: 1, fingerprint, capturedAt, sourcePath, axes, variant, tree }`。`tree` は既存の `ExportNode` をそのまま使う
- 書き込みタイミング:
  - `export_component` / `export_to_files` の live ビルド後（`src/agent/bridge.ts` の `exportCaps().build` をラップして POST）
  - 明示的な `snapshot_export` ツール（任意。ページが生きている間に全軸を撮る用途）
  - アイドル時の自動撮影は既定 off。必要なら `STORYCANVAS_SNAPSHOT_IDLE=1` で、描画済み上位 N 件だけを debounce して撮る
- 読み込み: `export_to_files` のサーバー経路で、スナップショット → JSON spec の static → `E_DISABLED` の順に試す。`mode: "static"` の明示時も同じ順
- 無効化条件（すべて fingerprint に含め、不一致なら捨てる）:
  - ストーリーソースの内容ハッシュ（`sourcePath` の実ファイル）
  - `src/styles/app.css` と `glisse` のバージョン（テーマ・グローバル CSS の変更検知）
  - `CAPTURE_PROPS` の内容ハッシュ（キャプチャ定義の変更）
  - スナップショット schema バージョン
  - ブラウザの UA メジャーと viewport（メディアクエリ・コンテナ幅の差）
  - 軸（variant / theme / width / locale）
- 手動の `refresh: true`（または `purge_export_snapshots`）で即時再取得・削除
- サイズ: 1 variant あたりの上限 256 KB、1 story あたり 2 MB、全体 32 MB。超えたら保存を拒否し、既存の有効なスナップショットを残す（切り詰めない）。推定では 100 ノードの variant が 20–100 KB 程度だが、実測はスパイクで行う（未測定）
- 応答には `capturedAt` と fingerprint の短縮表示を `notes` に残す。時刻による自動失効はしない（ソース・CSS が同じなら有効）。30 日超は警告のみ

**B. Node で CSS カスケードを解決する**

`linkedom` で HTML を作り、`lightningcss` / `postcss` でセレクタ照合と優先度計算を行う案。クラスは解決できても、レイアウト（%、flex/grid、font 依存）、`@media` / `@container`、`color-mix`、相対単位を計算できない。Tailwind / UI ライブラリの CSS 取り込みも必要で、live との一致は保証できない。実装 L、保守コスト大のため採用しない。SSR（項目 2）の「見た目以外」の補助には使える。

**C. export 時にヘッドレスブラウザを起動する**

正確だが ego lite 前提と追加プロセスの方針に反する。CI も重くなるため不採用。

**D. タグ別既定スタイルを増やす**

差は縮まっても「一致」にはならない。恒久的な保守対象が増えるため不採用。

### 変更対象

| ファイル | 変更 |
|---|---|
| `src/export/snapshot.ts`（新規） | `StyleSnapshot` 型、`snapshotKey`、`fingerprintOf`、`validateSnapshot`、`selectSnapshot`、サイズ上限 |
| `vite/workspace.ts` | `POST /export/snapshot`、`GET/DELETE /export/snapshot/:storyId`、メモリ + ディスクキャッシュ、`/export/static` の解決順 |
| `src/agent/bridge.ts` | `exportCaps().build` のラップ、live モデルの POST、`snapshot_export` 用フック |
| `src/export/index.ts` | `buildModelFor` の static 優先順（ページ内で snapshot を引ける場合のみ） |
| `src/core/tools.ts` | `export_to_files` の説明・`source` / `notes` / `elapsedMs`、任意の `snapshot_export` |
| `src/export/static.ts` | スナップショット入力を受け取れる `buildStaticFromSnapshot`。既存の JSON 経路は残す |
| `README.md` | 保存先・無効化・制約の追記 |

### テスト

- unit `scripts/unit/export-snapshot.test.mjs`: fingerprint の安定性、ソース/CSS/schema/UA の各不一致で拒否、サイズ上限、壊れた JSON の破棄
- E2E `scripts/verify-export-snapshot.mjs`（egolite）:
  1. TSX story（例: `glisse/button`）を表示し live export
  2. スナップショットが保存されたことを API で確認
  3. タスクを終了してページを落とす
  4. `export_to_files mode:auto` が 1.5 秒以内に `source: server` で 10/10 形式を返す
  5. live 時の ExportModel ツリーと snapshot 由来のツリーが deep equal
  6. ソースを一時変更 → スナップショットが拒否され、JSON 以外は `E_DISABLED` / `E_NOT_CAPTURED`。復元後に再び有効
  7. 容量超過時に保存が拒否され、既存スナップショットが壊れない
- `finally` で生成ファイル・スナップショット・一時変更を削除

### 完了条件

- ページを閉じた後、一度でも live export した TSX/CSF story の `export_to_files` が `source: server`・全 10 形式・1.5 秒以内
- snapshot 由来のツリーが live のツリーと完全一致（スタイル・属性・テキスト）
- ソース / `app.css` / schema / 軸のいずれかを変えると必ず無効化される
- 上限超過時に無言の切り詰めがなく、保存拒否が返る

### 互換性・危険側の緩和

- 既存の JSON static は不変。TSX/CSF の明示 `static` は、有効なスナップショットがある場合だけ成功する（追加の成功経路）
- スナップショットのディスク書き込みは `STORYCANVAS_ALLOW_WRITE=1` のときだけ。旗 off ではプロセス内メモリのみで、終了時に消える
- storyId・パス・サイズ・ツリー深さ・ノード数を検証する。ページ由来の JSON をそのまま信用せず、`ExportNode` の形に正規化する
- 古い見た目を黙って返さないよう、`capturedAt` と fingerprint を必ず `notes` に出す
- 既知の限界: グローバル CSS の変更を `app.css` と `glisse` バージョンでしか検知しない。`src/styles/` を分割した場合はハッシュ対象を再定義する

### 規模・依存

M（3–5 日）。項目 3 の完了後に計測すると待ち時間の効果を確認しやすい。項目 2 の前提になる。

---

## 2. TSX / CSF の staticSource 不在

### 原因（特定済み）

- `src/stories/types.ts` の `staticSource` は JSON spec 専用。`src/stories/specSource.ts` 46 行だけが設定し、`globSource`（`.story.tsx`）と `csfSource`（`.stories.tsx`）は設定しない。
- `buildStaticExportModel` は `staticSource` が無いと即 `E_DISABLED`（`src/export/static.ts` 275–278 行）
- `buildModelFor` の auto は「ページに描画済みなら live、無ければ static」（`src/export/index.ts` 91–99 行）なので、TSX/CSF はページが無いと失敗する
- サーバー `/export/static` は `.story.json` しか読まないため、TSX のサーバー側 static 経路も無い

### 解決案

**A. スナップショットを TSX / CSF にも適用する（第一採用）**

項目 1 のストアは story 種別を問わないため、一度でも描画・export した TSX/CSF は exact static が可能になる。これで「描画後にページが無い」ケースは解決する。未描画時のためだけに SSR を足すかは要件次第。

**B. `react-dom/server` で prerender する（条件付き採用）**

- `react-dom` 19.2.4 は依存にあり、`renderToStaticMarkup` は利用可能
- 純関数コンポーネント、`useState` の初期値、`useMemo` は動く。`useEffect` / `useLayoutEffect` は実行されない。モジュール先頭の `window` / `document` / `WebGPU` / CSS の副作用 import は失敗する
- 「純 React か」を静的に判定する一般解はない。作者の明示 opt-in に限定する:
  - `defineStory` の meta に `static: { ssr: true }`（新規任意フィールド）
  - CSF は `parameters.storycanvas.static = 'ssr'`
  - マーカーが無い story は `E_DISABLED` のまま
- 実行は Vite プロセス内ではなく子プロセスで行う。`esbuild` で story を一時 ESM に束ね、子プロセスが import → `renderToStaticMarkup` → HTML を返す。5 秒で kill、環境変数は最小、可能なら Node の permission model で読み取りをプロジェクト内に限定する
- 得られた HTML は `linkedom` でパースし、`ExportNode` に変換する。スタイルは `static.ts` のタグ別近似を使い、**computed style ではない旨を notes に明記**する。正確な見た目が必要なら項目 1 のスナップショットを使う
- `useEffect` 前提の表示、ブラウザ API、画像 URL、CSS クラス依存の見た目は保証しない。失敗は `E_SSR_FAILED` で返し、dev サーバーを落とさない

**C. Vite の `ssrLoadModule` を親プロセスで呼ぶ**

無限ループを止められず、プロジェクトコードを dev サーバープロセス内で実行する危険がある。不採用。

**D. ヘッドレスブラウザで描画して static 化**

正確だが ego lite 前提と追加プロセスの方針に反する。不採用。

### 変更対象

| ファイル | 変更 |
|---|---|
| `src/stories/types.ts` | `static?: { ssr?: boolean }`（任意） |
| `src/stories/defineStory.ts` / `src/stories/csf.ts` | マーカーの受け渡し |
| `src/export/ssr.ts`（新規） | HTML → `ExportNode` 変換、タグ別スタイル適用、notes |
| `scripts/export-ssr-worker.mjs`（新規） | esbuild バンドルの import、`renderToStaticMarkup`、タイムアウト、JSON 応答 |
| `vite/workspace.ts` | `/export/static` の TSX/CSF 分岐、`STORYCANVAS_ALLOW_STATIC_SSR`（既定 off）、子プロセス起動・kill |
| `src/core/tools.ts` | `E_SSR_FAILED` / `E_DISABLED` の説明、`source: "ssr"` |
| `package.json` | `linkedom`（実装時。既存依存で代替できるなら不要） |

### テスト

- E2E `scripts/verify-export-ssr.mjs`:
  - opt-in の純 React な TSX fixture を未描画で static export → 10 形式、テキスト・構造・属性が正しい
  - `window` をモジュール先頭で参照する fixture → `E_SSR_FAILED`、dev サーバーは生存
  - 無限ループ fixture → 5 秒以内に kill、後続の通常 export が成功
  - マーカー無し → `E_DISABLED`
  - 旗 off → 従来どおり `E_DISABLED`
- unit: HTML → `ExportNode` の変換（テキスト分割、属性、SVG、深さ上限、サイズ上限）

### 完了条件

- opt-in した純 React story が未描画でも 3 秒以内に 10 形式を生成できる
- 危険な story がサーバーを落とさず、安定コードで失敗する
- 出力のスタイルが近似であることが notes に必ず出る
- 旗 off では既存挙動が 1 バイトも変わらない

### 互換性・危険側の緩和

- 既定 off。マーカーも既定なし。既存 TSX/CSF の auto は live のまま
- サーバーでプロジェクトコードを実行する新しい危険があるため、子プロセス・最小 env・読み取りルート限定・ネット遮断・タイムアウト・出力上限を必須にする
- マーカーは作者の宣言であり、純粋性の証明ではない。失敗時のフォールバックを必ず用意する
- 見た目の正確性は保証しない。exact static は項目 1 のスナップショットに一本化する

### 規模・依存

M（SSR を実装する場合）。項目 1 で「一度描画した後の static」を満たせるなら、SSR は未描画要件が本当に必要になってからでよい。

---

## 3. ページ能力キャッシュが古いと export が 10 秒待つ

### 原因（特定済み）

- `vite/workspace.ts` は `POST /page-capabilities` で `state.pageCaps` を更新する（339–361 行）が、`GET /capabilities` は `updatedAt` をそのまま返すだけで TTL 判定をしない（322–336 行）。タブを閉じても `pageCaps` は残る
- `src/agent/bridge.ts` は起動時と 1.5 秒後の 2 回しか能力を送らない（406–408 行）。ハートビートが無い
- `mcp/runtime.mjs` の `capabilities` は 5 秒キャッシュ（71–83 行）。古い「ページあり」を最大 5 秒保持する
- `src/core/tools.ts` の `export_to_files` は `info.page` が truthy ならページへ転送する（980–996 行）。ページが無いと `/results/:id` の long poll が 10 秒（`vite/agent.ts` 231 行）または runtime の 12 秒 timeout まで待つ。これが「一度だけ 10 秒待つ」の実体

### 解決案

**A. ハートビート + TTL + 即時削除 + capabilities refresh（採用）**

- ページは 3 秒ごとに `/page-capabilities` へ heartbeat を送る（可視状態に関係なく。バックグラウンドのタイマー間引きは TTL 10 秒で吸収）
- `pageCaps` に `clientId` と `bootId` を保存。`GET /capabilities` は `now - updatedAt <= 10s` のときだけ `page` を返し、古ければ `page: null` と `pageStale: { clientId, ageMs }` を返す
- `pagehide` / `beforeunload` で `DELETE /page-capabilities`（`clientId` 付き、`sendBeacon` または `fetch keepalive`）。正常終了は即時、クラッシュは TTL で回収
- `export_to_files` は能力照会を `{ refresh: true }` で行い、runtime の 5 秒キャッシュを迂回する
- `bootId` が変わったら古い能力を破棄する。リロード直後に古い「ページあり」を信じない
- 応答に `pageDecision: "none" | "live" | "timeout"` と `elapsedMs` を追加し、どこで待ったかを測れるようにする

**B. 短い timeout でページへ probe する**

能力確認の代わりに 1–2 秒でページ要求を打ち切り、失敗なら static にする案。ビジーなだけのページを「未接続」と誤判定し、live であるべき export を static に落とす。誤判定のコストが大きいため単独では採用しない。A で TTL をすり抜けた場合の最終フォールバックとしてだけ使う（その場合も `pageDecision: "timeout"` と note を残す）。

**C. リクエスト受付時にページ不在なら 409 を返す**

`/requests` の時点で生存を確認する案。A の TTL と実質同じで、キューに積んでから判定する分だけ遅い。A に統合する。

### 変更対象

| ファイル | 変更 |
|---|---|
| `vite/workspace.ts` | `pageCaps.bootId`、`PAGE_CAPS_TTL_MS`、`livePageCaps(now)`、GET の TTL 判定、`DELETE /page-capabilities`、heartbeat の受理 |
| `src/agent/bridge.ts` | 3 秒 heartbeat、`bootId`、`pagehide` の削除送信、能力の定期再送 |
| `mcp/runtime.mjs` | `capabilities({ refresh: true })` を export 経路で使用、キャッシュ TTL の見直し |
| `src/core/tools.ts` | `pageDecision` / `elapsedMs` の出力、auto の分岐 |
| `src/core/protocol.ts` | `PageCapabilities.bootId?`（任意。既存互換） |

### テスト

- unit: `livePageCaps` の境界（9.9 秒 / 10.1 秒）、`bootId` 変更で破棄、`clientId` 不一致の削除無視
- E2E `scripts/verify-export-stale.mjs`:
  1. ページ接続中に `export_to_files` → `pageDecision: live`
  2. タブを正常終了（`finish`）→ 直後の `export_to_files` が 1.5 秒以内に `source: server`・`pageDecision: none`
  3. heartbeat を止めて TTL 経過 → `page: null`、static へ即時
  4. 生きているページで連続 10 回 export → すべて live
- 既存の `verify-export-static` / `verify-session` を回帰確認

### 完了条件

- 正常終了したタブの直後、auto export が 1.5 秒以内に server static へ倒れる
- クラッシュ相当（heartbeat 停止）でも TTL 10 秒以内に `page: null`
- 生きているページの export が static に誤判定されない（連続 10 回）
- `elapsedMs` と `pageDecision` が応答に出る

### 互換性・危険側の緩和

- `page` が `null` になるタイミングが「タブを閉じた後もずっと残る」から「10 秒後」に変わる。`page: null` を扱えないクライアントは既に `NO_PAGE` を扱っている前提だが、`pageStale` を追加して診断可能にする
- TTL を短くしすぎるとビジー時に誤判定する。heartbeat 3 秒 / TTL 10 秒を初期値とし、テストで調整する
- 削除は `clientId` 一致時のみ受け付ける。他タブの能力を消さない

### 規模・依存

S（1 日）。項目 1 の待ち時間計測の前提。

---

## 4. eval が hard sandbox ではない / eval_page が CPU を占有する

### 原因（特定済み）

- `src/agent/bridge.ts` の `eval_page` は `sandbox="allow-scripts"` の iframe で `AsyncFunction` を実行する。opaque origin と CSP で DOM / storage / network は遮断できるが、iframe は同じレンダラープロセス・同じメインスレッドで動く。無限ループ中は親の timeout コールバックも動かず、iframe を消して CPU を解放できない
- `vite/workspace.ts` の `eval_node` は `worker_threads` + `vm`。既定では `require` / `process` / `fetch` を渡さないが、`allow: ["fs"]` 等で `require('fs')` をそのまま注入し（`ALLOW_MODULES`、92–110 行付近）、ホストの任意パスを読み書きできる。`vm` はセキュリティ境界ではなく、`vm` 脱出時の被害を止める層が無い
- worker の `terminate` と 128 MB 上限はある（`runNodeEval` 204–239 行）が、プロセス境界・パス allowlist・回数/サイズ上限は無い
- 旗は既定 off（`EvalPage` / `EvalNode`）で、これは維持する

### 解決案

**A. ノード評価を子プロセス + 安全 API + permission model に移す（採用）**

- 親の `runNodeEval` は `node scripts/eval-node-worker.mjs` を spawn し、コードを stdin で渡す。結果は stdout の JSON 1 行。timeout で **SIGKILL** し、プロセスを確実に消す
- 子プロセスは `vm` コンテキストでコードを実行するが、ホスト API は生 module ではなく capability API だけを渡す:
  - `fs`: `readText(rel, maxBytes)` / `readDir` / `stat` / `exists`。`realpath` 後に許可ルート（`src/.../generated`, `out`, プロジェクトルートの読み取り専用範囲）内かを検査。1 回 1 MB、合計 100 回まで
  - `fsWrite`: 新設。`STORYCANVAS_ALLOW_WRITE=1` と許可ルート内のみ。1 回 1 MB、20 回まで
  - `net`: `fetch(url, opts)` のラッパー。`STORYCANVAS_FETCH_ORIGINS` + 同一 origin のみ、応答 1 MB、10 回、10 秒
  - `child`: 廃止（`E_DISABLED`）。シェル実行は許可しない
  - `os`: `cpus` / `totalmem` / `freemem` / `platform` / `arch` / `release` の読み取りのみ
  - `process`: 既存の限定シム（`cwd()` / `argv` / `env: {}` / `platform` / `version` / `arch`）のみ
  - 生の `require` / `import` / `Buffer` 以外の Node 組み込みは渡さない。`vm` の `codeGeneration: { strings: false, wasm: false }` は維持
- 子プロセス起動時に Node の permission model を可能なら使う（この環境は Node 26 で `--permission` を確認済み。対応範囲は `--allow-fs-read` / `--allow-fs-write`）。Node 22.18 ではフラグ名・対応が異なるため実行時検出し、無い場合は安全 API のみで運用する。permission model は defense-in-depth であり、API 制限の代替にはしない
- 出力は 256 KB、ログは 200 行 / 8 KB に制限。子プロセスの env は最小（`PATH` 等のみ）、cwd はプロジェクトルート
- 評価ごとにプロセスを作り、再利用しない。ゾンビ・残留メモリを残さない

**B. ページ評価に worker モードを追加する（採用、DOM モードは残す）**

- `eval_page` に `mode: "dom" | "worker"` を追加（既定 `dom` で後方互換）
- `worker` は iframe 内で `Blob` から `Worker` を作り、`terminate()` で CPU を解放する。DOM には触れない。結果は iframe 経由で返す
- iframe の CSP に `worker-src blob:` を追加する（現状の `default-src 'none'` では Worker が作れない可能性が高い。実機確認が必要）
- `dom` は従来どおり。timeout 時に iframe を破棄するが、メインスレッドがビジーな間は保証できない旨を説明と監査ログに残す
- 出力上限・実行時間上限・同時 1 実行を追加する

**C. ブラウザプロセスを分離する**

ヘッドレス Chrome を別プロセスで起動して eval する案。ego lite 前提・追加プロセス・プロファイル管理のコストが大きく、製品の検証方針にも反するため不採用。

**D. eval を廃止する**

既存のデバッグ経路を失う。旗 off の既定を維持したまま段階的に縮小する方がよい。不採用。

### 変更対象

| ファイル | 変更 |
|---|---|
| `scripts/eval-node-worker.mjs`（新規） | 子プロセスの entry。stdin のコード、capability API、vm、JSON 応答 |
| `vite/workspace.ts` | `runNodeEval` を spawn + kill に変更、`allow` を capability 名として解釈、permission flags の検出、監査 |
| `src/core/eval-policy.ts`（新規、任意） | パス正規化・許可ルート・回数/サイズ上限を純関数化して unit 可能に |
| `src/agent/bridge.ts` | `eval_page` の `mode`、worker 生成・terminate、CSP、出力上限、監査 |
| `src/core/tools.ts` | `eval_node` / `eval_page` の説明・`mode`・失敗コード |
| `scripts/verify-eval.mjs` | 新しい拒否系・kill 系の検証 |
| `README.md` | 「vm は境界ではない」から「子プロセス + API 制限 + 可能なら permission model」へ更新。残存リスクも明記 |

### テスト

- unit: パス正規化（`..`、symlink、ルート外、null バイト）、サイズ・回数上限、`allow` の解釈
- E2E `scripts/verify-eval.mjs` 拡張:
  - `allow: ["fs"]` で許可ルート外の読み取りが拒否される
  - 1 MB 超のファイル、100 回超の呼び出しが拒否される
  - `child` / `net` の未許可時と許可時の境界（許可 origin のみ）
  - 無限ループが timeout + 1 秒以内に kill され、`ps` に子プロセスが残らない
  - 256 MB 確保の試行が子プロセスだけを落とし、親は生存
  - `eval_page mode:"worker"` の無限ループが terminate され、直後の `describe_canvas` が 1 秒以内に応答
  - `mode:"dom"` の既存テストが通る
- 旗 off の 403 が不変であること

### 完了条件

- 許可ルート外の fs 読み書き、未許可 origin の fetch、child 実行がすべて安定コードで拒否される
- 無限ループの node 評価が timeout + 1 秒以内に消え、親プロセス・後続評価に影響しない
- worker モードの無限ループ後、ページが 1 秒以内に操作可能
- 既定 off・既存の `eval_page`（mode 省略）の出力形式が不変

### 互換性・危険側の緩和

- `allow: ["fs"]` の意味が「生 fs」から「読み取り専用の制限 API」に変わる。旗 off が既定なので外部影響は限定的だが、既存の eval スクリプトは移行が必要。README に破壊的変更として明記する
- `child` は廃止。必要な場合は新しい明示フラグと監査を設計するまで提供しない
- permission model は Node のバージョン差があるため、無い環境では「API 制限 + 子プロセス kill」に留まる。vm 脱出の残余リスクはゼロにならないと明記する
- ページの `dom` モードは CPU 占有の残余リスクが残る。既定を `dom` のままにするなら、その事実をツール説明と README に残し、`worker` を推奨経路にする

### 規模・依存

L（5–8 日）。独立して実装可能。セキュリティレビューと移行告知を含む。

---

## 5. nodeEdits の復元が E2E で未検証

### 原因（特定済み）

- 復元の実装はある: `src/App.tsx` の `nodeEdits` state（285 行）、`onNodeRects`（297–308 行）、`moveCell`（709–711 行）、スナップショット復元（759–761 行）
- unit `scripts/unit/session-state.test.mjs` は `nodeEdits` の形と roundtrip を検証している
- E2E `scripts/verify-session.mjs` は selection / query / tags だけを操作し、セル矩形を動かしていない。そのため「sessionStorage に保存され、reload 後に `StoryFrame` の rect へ戻る」経路が無検証

### 解決案

**A. 既存の `verify-session.mjs` を拡張する（採用）**

新しいスクリプトを増やさず、同じ full reload の流れでセル移動を 1 回入れる。

1. 対象 story を選択し、`move_cell { key, dx: 120, dy: 60 }` を実行
2. `window.__scNodeRects[key]` と sessionStorage の `nodeEdits[key].rect` が一致するまで待つ
3. `q` / `tags` を落として full reload
4. `__scNodeRects[key]` が移動後の rect と一致するまで待つ（誤差 0.01）
5. Reset 相当（`reset` ツール）で `nodeEdits` が空になり、rect が元に戻る

**B. 専用の `verify-node-edits.mjs` を作る**

分離はできるが、起動・レイアウト待ちが重複する。A で足りる。

**C. unit だけ増やす**

保存形式は既に検証済みで、DOM 再適用の穴は埋まらない。不採用。

### 変更対象

| ファイル | 変更 |
|---|---|
| `scripts/verify-session.mjs` | `move_cell`、`__scNodeRects`、`nodeEdits` の待機・照合・reset を追加 |
| `README.md` | `verify:session` の検証範囲に nodeEdits を追記 |

### テスト・完了条件

- reload 前後で `__scNodeRects[key]` の x/y/width/height が 0.01 未満の差
- sessionStorage の `nodeEdits[key].rect` が同じ値
- reset 後に `nodeEdits` が空で、rect が元のレイアウト値に戻る
- 既存の selection / filter / 壊れた JSON のチェックがすべて通る
- egolite 1 本で完結し、`finally` でタスクを終了する

### 互換性・危険側の緩和

- テストのみ。製品挙動の変更なし
- `__scNodeRects` は開発用グローバル。既に存在するものを読むだけで、新しい公開 API は増やさない

### 規模・依存

S（半日）。独立。

---

## 6. view / find が story 内側のテキストを返さない

### 原因（特定済み）

- `src/agent/bridge.ts` の `buildPayload` は `view.describe({ rect: bounds(), depth: 3, name: nameOf })` を呼ぶ（121–127 行）
- `src/App.tsx` の `nameOf` は `keyOfNode(el)` でセルキーを引き、そのセルのラベルを返す（345–350 行）。`keyOfNode` は `canvas.getNodeOf(el)` のルートノードから `[data-sc-key]` を探すため、**セル内のすべての子孫要素が同じラベル名を持つ**（320–325 行）
- gpucanvas の `read` は `role` / `name` / `text` / `value` のいずれかがある要素を meaningful とし、meaningful な祖先ごとに depth を 1 減らす（`node_modules/gpucanvas/dist/chunk-327IP7DV.js` の `createAgentView` / `read`）
- ルート wrapper → `sc-frame` → label/body の各段がすべて name を持つため、depth 3 は frame の外枠で使い切られる。story の markup まで到達せず、内側テキストが view に出ない
- `find` は view を平坦化して `name` / `text` を検索するだけなので、view に無いテキストは見つからない
- `add_mark` は view の id しか受け取らないため、view に現れない内側要素は指定できない（`idOf` は depth 8 で探すが、発見経路が無い）

### 解決案

**A. nameOf をセルルート限定にし、depth を広げる（採用）**

- `nameOf` は「その要素自身がセルルート（`canvas.getNodeOf(el) === el` または `data-sc-key` を持つ）」場合だけラベルを返す。子孫は名前なしにする
- `buildPayload` の depth を 3 → 6–8 に上げる。name の消費がなくなるため、実際の有効 depth は大幅に増える
- 出力ノード数と文字数の上限を設ける（例: 2,000 ノード、1 ノード 120 文字、全体 512 KB）。超えたら `truncated: true` を付け、黙って切らない
- `find` は view の `text` / `name` / `value` を従来どおり検索。必要なら親コンテナに `textSummary`（子孫テキストの先頭 120 文字）を追加するが、まずは depth 修正で足りるか実測する

**B. depth だけ上げる**

name が全要素に付いたままだと depth を 8 にしても消費が速く、payload が膨らむだけで解決しない。不採用。

**C. gpucanvas を fork / patch する**

`ownText` を textContent 集約に変える、name の適用範囲を変える等は本質的だが、外部依存の patch 管理が必要。upstream に issue / PR を出す案として併記。採用は A の後。

**D. bridge で独自に DOM を走査する**

`canvas.getElementRect` と `querySelectorAll` でツリーを作る。制御は効くが、gpucanvas の id 管理・SVG 判定・role 推定を二重実装する。A で不足する場合の次善策。

### 変更対象

| ファイル | 変更 |
|---|---|
| `src/App.tsx` | `nameOf` をセルルート限定に変更（`agentCtxRef` の closure） |
| `src/agent/bridge.ts` | `buildPayload` の depth、ノード/文字数上限、`truncated`、必要なら `textSummary` |
| `src/core/tools.ts` | `view` / `find` の説明に深さ・上限・`truncated` を追記 |
| `scripts/verify-view-text.mjs`（新規） | 内側テキストの発見と注釈 |

### テスト

- E2E `scripts/verify-view-text.mjs`:
  - 6 段以上ネストした fixture に日本語の sentinel を置き、`view` の `text` に sentinel が出る
  - `find { query: sentinel }` が該当ノードを返す
  - 返った id で `add_mark { kind: "note" }` が成功し、`.marks/marks.json` に保存される
  - リロード後、mark が同じ rect（誤差 1px）に再描画される、または解決できない場合は点注釈へフォールバックする
  - ノード数上限を超える story で `truncated: true` が返り、応答が 512 KB 以下
- unit: `nameOf` のルート限定ロジックを純関数に切り出せるなら追加

### 完了条件

- 深いネストの sentinel が `view` に出て、`find` で 1 件以上返る
- その id で `add_mark` が成功する
- payload が上限内で、切り詰め時は `truncated` が立つ
- 既存の `select_story` / `describe_canvas` / mark の検証が通る

### 互換性・危険側の緩和

- `view` のノード数と応答サイズが増える。上限と `truncated` を必須にする
- ノード id はページセッション内の連番で、depth 変更により割り当て順が変わる。保存済み mark の `targetId` が別要素を指す可能性がある（既存の弱点）。対策として mark に `targetKey`（`data-sc-key`）と `targetPath` / `targetRect` を保存し、再読み込み時は path → rect の順で解決する。少なくとも rect 一致が無ければ点注釈に落とす
- `nameOf` の変更でセルルート以外の名前が消えるため、既存の `find` がラベル名で要素を探していた用途は、セルルート 1 件に集約される。これは意図した変更だが、README に明記する

### 規模・依存

S〜M（1–2 日）。mark の安定化まで含めると M。独立。

---

## 7. KPI の VRT がホスト負荷で揺れる

### 原因（特定済み）

- `scripts/verify-kpi.mjs` は VRT を 3 回、毎回 `?mode=gpu&vrt=100&force=1` へ再遷移して測る（40–56 行）。ウォームアップを除外せず、3 標本の中央値で `vrt10s` を判定する（208–219 行）
- `src/measure/vrt.ts` の `totalMs` は 100 ノードの GPU snapshot（`snapshotAll`、同時 4）、最大 4 秒の settle、差分、最大 12 サンプルの blob 化を含む（61–131 行）。ホストの GPU / WindowServer / 他アプリの負荷で各段が伸びる
- 実測でも同じコードで 2 回目が 11.2 / 10.1 / 6.8 秒（中央値 10.088）、3 回目が 6.9 / 7.4 / 10.4 秒（中央値 7.355）と二峰性を示した。閾値 10 秒に対して中央値が境界をまたぐ
- 負荷・GPU 状態を記録していないため、失敗がコード由来か環境由来か判定できない

### 解決案

**A. ウォームアップ + 5 標本の中央値 + 環境記録（採用）**

- 最初の 1 回は計測せずウォームアップとして捨てる（シェーダ・フォント・GPU ドライバの初回コストを除外）
- 計測は 5 回。中央値で `vrt10s` を判定する。全標本・`baselineMs` / `settleMs` / `afterMs` / `diffMs` を JSON に残す
- 各標本の直前に `os.loadavg()`、CPU 数、`window.devicePixelRatio`、UA を記録する
- 実行前に load average がコア数の一定割合（例: 70%）を超えていれば `environment: "contended"` と記録する。その実行は「失敗」ではなく「判定不能」として扱い、静かな環境での再実行を要求する。機能ゲート（HMR、filmstrip、baseline 等）は常に判定する
- 閾値 10 秒は変えない。5 標本でも中央値が 10 秒を超えるなら、コード側の VRT 最適化（snapshot の並列度・readback のバッチ化）を別途調査する

**B. 閾値を 12 秒へ上げる**

回帰を隠す。製品の性能予算を変える判断が別途必要で、単独では採用しない。

**C. 固定のキャリブレーション処理で正規化する**

空ページの rAF や小さい VRT を同時に測り、比率で補正する案。マシン差は吸収できるが、実装と解釈が複雑で、VRT の絶対予算を曖昧にする。A で足りない場合の次善策。

**D. VRT の実装を最適化する**

`snapshotAll` の同時度、`snapshot` の readback 回数、`waitSettle` の待ち方をプロファイルする。効果はある可能性があるが、まず測定を安定させてから。A の後に別スパイク。

### 変更対象

| ファイル | 変更 |
|---|---|
| `scripts/verify-kpi.mjs` | VRT を warmup 1 + 計測 5 に変更、中央値、環境記録、`inconclusive` の扱い |
| `scripts/lib/ego-driver.mjs` | 必要なら `loadavg` / CPU 数の取得ヘルパー、VRT 標本の要約 |
| `src/measure/vrt.ts` | 変更なし（まずは測定側のみ）。最適化する場合は `snapshotAll` の並列度を引数化 |
| `README.md` | KPI の判定方法と「負荷時に判定不能」の扱いを追記 |

### テスト・完了条件

- 連続 3 回の KPI 実行で、各回 5 標本・ウォームアップ除外・中央値 < 10 秒
- `kpi-verify.json` に全標本、loadavg、CPU 数、`environment` が残る
- load が高い実行は `inconclusive` として記録され、機能ゲートの失敗と混同されない
- 既存の DOM 60fps / filmstrip / baseline / HMR の判定が変わらない

### 互換性・危険側の緩和

- 実行時間は VRT が 3 → 6 回になり、KPI 全体で数分増える。`--quick`（3 標本）は開発用に残してよいが、正式判定は 5 標本とする
- 「負荷時に判定不能」はゲートを緩めるように見えるため、機能ゲートは常に判定し、性能ゲートだけを環境条件付きにする。判定不能を合格として扱わない
- 閾値は下げない。上げる場合は製品の性能予算変更として別途承認する

### 規模・依存

S（半日〜1 日）。独立。項目 1 の待ち時間計測とは無関係。

---

## 横断的な検証とリリース条件

各項目の完了時に、以下をセットで実行する。

- `npx tsc --noEmit`
- `npm test`（unit / `check:contract` / `lint:test`）
- `npm run build`
- 追加した `verify:*` と、影響する既存ゲート（最低: capabilities / authoring / export / export-static / eval / session / mcp / csf / locale / drill / lod）
- 最終的に `verify:kpi`

ツール schema を変える項目（2 のマーカー、4 の `mode`、6 の任意引数、1 の任意ツール）は、`contract/tools.json` を再生成し、`check:contract` と README のツール表を更新する。旗の既定値は変えない。

## 実装規模のまとめ

| 項目 | 規模 | 主な依存 | 主な残余リスク |
|---|---|---|---|
| 1. スナップショット | M | 3 の計測基盤があると効果確認が容易 | CSS 変更の検知範囲、スナップショットの鮮度 |
| 2. SSR / スナップショット | M | 1 | サーバーでの story 実行、純 React の保証不可、スタイル近似 |
| 3. 能力 TTL | S | なし | TTL とビジーページの誤判定 |
| 4. eval 分離 | L | なし | Node バージョン差、VM 脱出の残余、既存 allow の移行 |
| 5. nodeEdits E2E | S | なし | なし |
| 6. view / find 深さ | S〜M | なし | ペイロード増、mark の id 安定性 |
| 7. KPI 安定化 | S | なし | 環境依存の判定不能 |

1 と 2 は「スナップショットを正とする」ことで一貫させる。2 の SSR は未描画時だけの補助で、見た目の正確性は 1 に譲る。4 は最も大きいため、旗 off の既定を維持したまま最後に着手する。
