# StoryCanvas（Claude Code プラグイン）

StoryCanvas の無限キャンバスを Claude Code から操作するためのプラグインです。ツール定義は StoryCanvas リポジトリの `src/core/tools.ts` にある 1 つのコアをそのまま使います（このプラグインは起動口とコマンド定義だけを持ちます）。

## 前提

- StoryCanvas の dev サーバーが起動している（既定 `http://localhost:5174`）
- その URL をブラウザタブで開いている（ページ側ブリッジが `/__storycanvas/agent/requests` をポーリングする）
- Node 22.18 以降（Node 24 推奨）。`mcp/server.mjs` は同梱のコンパイル済み JavaScript（`runtime/`）を読み、Node の型ストリッピングには依存しない。
- `pr_comment` を使う場合のみ `gh` の認証済み環境

接続先は `STORYCANVAS_URL`、リポジトリ場所は `STORYCANVAS_REPO_DIR` で上書きできます。

## 導入

開発中はプラグインディレクトリを直接指定して起動できます。

```bash
claude --plugin-dir /path/to/GPUStory/claude-plugin
```

リポジトリ直下の `.claude-plugin/marketplace.json` は、この `claude-plugin/` を参照しています。常設する場合は、設定変更を意図したうえでローカルの checkout から導入します（実際の導入は未検証）。

```bash
claude plugin marketplace add /absolute/path/to/GPUStory
claude plugin install storycanvas@storycanvas-marketplace
```

marketplace とプラグインディレクトリは `claude plugin validate` による静的検証済みです。アイコンとソースへの参照を含みますが、StoryCanvas 本体を単独で配布するものではありません。

`storycanvas-mcp.mjs` は `STORYCANVAS_REPO_DIR` → プラグインの親ディレクトリ → cwd の順に `mcp/server.mjs` を探します。プラグインだけを別の場所へコピーした場合は `STORYCANVAS_REPO_DIR` を設定してください。

## コマンド

| コマンド | 動作 |
| --- | --- |
| `/storycanvas:view [x,y,w,h]` | キャンバス状態と表示範囲を取得 |
| `/storycanvas:find <語> [件数]` | 要素を検索 |
| `/storycanvas:capture [view\|id] [scale]` | PNG で撮影 |
| `/storycanvas:mark <kind> ...` | 注釈を追加 |
| `/storycanvas:marks [list\|resolve\|unmark\|export]` | 注釈の一覧・解決・削除・Markdown 出力 |
| `/storycanvas:pr-comment <PR> [本文]` | PR へコメント投稿（必ず dry-run → 承認の順） |
| `/storycanvas:operate <指示>` | 自然言語でセルを操作 |
| `/storycanvas:story <操作>` | story 一覧・選択・作成・variant 追加 |
| `/storycanvas:export-component <storyId> [形式\|all]` | 10 形式のコンポーネントコードを生成・保存 |

MCP ツールは `mcp__plugin_storycanvas_storycanvas__<ツール名>` の名前で登録されます。既存は `view` / `find` / `capture` / `add_mark` / `marks` / `unmark` / `resolve` / `export` / `pr_comment` / `center_cell` / `focus_cell` / `move_cell` / `add_instances` / `set_filter` / `describe_canvas`、Phase 13 の追加は `stories` / `select_story` / `export_component` / `eval_page` / `capabilities` / `create_story` / `add_story_variant` / `create_component` / `edit_generated_file` / `export_to_files` / `capture_to_file` / `write_file` / `eval_node`（全 30 specs、`mark` 別名を含む）。

## 注意

- ページ側のツール（`view` / `find` / `capture` / `add_mark` など）はタブが開いていないと実行できません。`page not connected` が出たらタブを確認してください。
- 書き込み・生成・eval は既定 off です。`STORYCANVAS_ALLOW_WRITE` / `STORYCANVAS_ALLOW_SCAFFOLD` / `STORYCANVAS_ALLOW_CODE_GEN` / `STORYCANVAS_ALLOW_EVAL_PAGE` / `STORYCANVAS_ALLOW_EVAL_NODE` を dev サーバーの環境に設定したときだけ有効になります。
- 外部エージェントの MCP 操作にモデル API キーは不要です。任意の in-app AI 設定とは別の経路です。
- `eval_page` は worker が既定で DOM はありません。DOM を調べるときは `view` / `find` を使います。`STORYCANVAS_EVAL_PAGE_MODE=dom` はメインスレッドを塞ぎ得る明示 opt-in です。
- `pr_comment` は既定で下書きだけを返します。投稿は `dryRun: false` を明示したときだけで、コマンドは下書き提示と承認を必ず挟みます。
- StoryCanvas の AI は操作専用です。物語や文章の生成は行いません。

## 未検証

- 実際の Claude Code セッションへの読み込み（`claude plugin validate` による静的検証のみ実施）
- `claude plugin marketplace add` / `install` 経由の導入（永続設定を変更するため未実施）
