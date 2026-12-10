# StoryCanvas（Claude Code プラグイン）

StoryCanvas の無限キャンバスを Claude Code から操作するためのプラグインです。ツール定義は StoryCanvas リポジトリの `src/core/tools.ts` にある 1 つのコアをそのまま使います（このプラグインは起動口とコマンド定義だけを持ちます）。

## 前提

- StoryCanvas の dev サーバーが起動している（既定 `http://localhost:5174`）
- その URL をブラウザタブで開いている（ページ側ブリッジが `/__storycanvas/agent/requests` をポーリングする）
- Node 22.18 以降（`mcp/server.mjs` が TypeScript を型ストリッピングで直接読む）
- `pr_comment` を使う場合のみ `gh` の認証済み環境

接続先は `STORYCANVAS_URL`、リポジトリ場所は `STORYCANVAS_REPO_DIR` で上書きできます。

## 導入

開発中はプラグインディレクトリを直接指定して起動できます。

```bash
claude --plugin-dir /path/to/GPUStory/claude-plugin
```

常設する場合は、`marketplace.json` を持つ自分用の marketplace ディレクトリにこの `claude-plugin/` を配置し、`claude plugin marketplace add <dir>` → `claude plugin install storycanvas@<marketplace-name>` で入れます（この手順は未検証）。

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

MCP ツールは `mcp__plugin_storycanvas_storycanvas__<ツール名>` の名前で登録されます。既存は `view` / `find` / `capture` / `add_mark` / `marks` / `unmark` / `resolve` / `export` / `pr_comment` / `center_cell` / `focus_cell` / `move_cell` / `add_instances` / `set_filter` / `describe_canvas`、Phase 13 の追加は `stories` / `select_story` / `export_component` / `eval_page` / `capabilities` / `create_story` / `add_story_variant` / `create_component` / `edit_generated_file` / `export_to_files` / `capture_to_file` / `write_file` / `eval_node`（全 29 specs、`mark` 別名を含む）。

## 注意

- ページ側のツール（`view` / `find` / `capture` / `add_mark` など）はタブが開いていないと実行できません。`page not connected` が出たらタブを確認してください。
- 書き込み・生成・eval は既定 off です。`STORYCANVAS_ALLOW_WRITE` / `STORYCANVAS_ALLOW_SCAFFOLD` / `STORYCANVAS_ALLOW_CODE_GEN` / `STORYCANVAS_ALLOW_EVAL_PAGE` / `STORYCANVAS_ALLOW_EVAL_NODE` を dev サーバーの環境に設定したときだけ有効になります。
- `pr_comment` は GitHub へ実際に投稿します。コマンドは dry-run の下書き提示と承認を必ず挟みます。
- StoryCanvas の AI は操作専用です。物語や文章の生成は行いません。

## 未検証

- 実際の Claude Code セッションへの読み込み（`claude plugin validate` による静的検証のみ実施）
- `claude plugin marketplace add` / `install` 経由の導入（private リポジトリのため未実施）
