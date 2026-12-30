---
name: storycanvas
description: StoryCanvas の無限キャンバスを操作する。要素ツリーの取得・検索・PNG 撮影・注釈の追加と解決・PR へのコメント投稿・AI によるセル操作（移動・フォーカス・複製・フィルタ）に加え、story / variant / component の作成、story 一覧と選択、10 形式のコンポーネント書き出し、ファイル出力、任意 JS 実行（明示 opt-in）を、CLI または MCP サーバー経由で実行する。StoryCanvas の dev サーバーとブラウザタブが開いているとき、または storycanvas / storycanvas-mcp を使う指示が出たときに使う。
---

# StoryCanvas 操作

StoryCanvas のキャンバスを外から操作する。ツール定義は StoryCanvas リポジトリの `src/core/tools.ts` に 1 か所だけあり、CLI と MCP はどちらもその同じコアを呼ぶ。どちらの経路でも結果は同じ。

## 前提

- StoryCanvas の dev サーバーが起動している。既定は `http://localhost:5174`。変更する場合は `STORYCANVAS_URL` か `--base` で指定する。
- その URL をブラウザタブで開いている。ページ側ブリッジが 500 ms ごとに要求を取りに行くため、タブが閉しているとページ側のツールは実行できない。
- Node 22.18 以降（Node 24 推奨）。`mcp/server.mjs` と `cli/storycanvas.mjs` は同梱のコンパイル済み JavaScript（`runtime/`）を読み、Node の型ストリッピングには依存しない。
- `pr_comment` を使う場合だけ `gh` の認証済み環境が必要。トークンは扱わない。

## CLI と MCP のどちらを使うか

- **MCP**（`storycanvas` サーバーが登録済みの場合）: 会話の中でそのままツールを呼ぶ。既定の経路。
- **CLI**（`storycanvas` コマンド）: MCP が未登録、または撮影結果をファイルへ保存したい（`capture --out`）、シェルスクリプトや CI から叩きたい場合に使う。

MCP が使えるか分からないときは `storycanvas` ツールが一覧にあるか確認し、無ければ CLI を使う。両方同時に叩かない。

## よく使う操作

CLI の例（`storycanvas` が PATH に無い場合はリポジトリで `node cli/storycanvas.mjs` に置き換える）:

```bash
storycanvas tools                              # 公開ツール一覧（JSON）
storycanvas view                               # 要素ツリーと表示範囲
storycanvas view --rect 0,0,1200,800           # world 座標で絞り込み
storycanvas find ボタン --limit 20              # name/text の部分一致検索
storycanvas capture view --out /tmp/shot.png   # 表示全体を撮影
storycanvas capture <要素 id> --scale 2 --out /tmp/cell.png
storycanvas describe                           # 選択・ズーム・フィルタの要約
storycanvas mark --kind note --target <id> --text "確認したい"
storycanvas marks                              # 注釈一覧
storycanvas resolve <id>                       # 解決済みにする
storycanvas export                             # 未解決の注釈を markdown へ
storycanvas ai chat "このセルを中央に"           # AI に操作を指示
storycanvas call add_instances '{"count":3}'   # 任意のツールを直接呼ぶ
storycanvas capabilities                       # 旗・許可ルート・ツール一覧
storycanvas stories [storyId]                  # story 一覧 / 1 件の要約
storycanvas select-story demo/locale --variant actions --theme dark
storycanvas create-story @spec.json --write --mount   # JSON 仕様から story を作成
storycanvas add-variant demo/locale @variant.json --write
storycanvas create-component @component.json --write
storycanvas export-component demo/locale --all --out out/my-export
storycanvas write-file out/note.txt "hello" --overwrite
storycanvas eval "return 21 * 2"               # worker eval（要 ALLOW_EVAL_PAGE、DOM 無し）
storycanvas eval "return process.cwd()" --node # node eval（要 ALLOW_EVAL_NODE）
```

MCP のツール名は `view` / `find` / `capture` / `add_mark`（別名 `mark`）/ `marks` / `unmark` / `resolve` / `export` / `pr_comment`、AI 操作は `center_cell` / `focus_cell` / `move_cell` / `add_instances` / `set_filter` / `describe_canvas`、作成・書き出し・eval は `stories` / `select_story` / `export_component` / `eval_page` / `capabilities` / `create_story` / `add_story_variant` / `create_component` / `edit_generated_file` / `export_to_files` / `capture_to_file` / `write_file` / `eval_node`。全 30 specs（29 定義 + `mark` 別名）。

## 判断ルール

1. 要素 id が必要な操作は、先に `view` か `find` で id を確定する。id を推測して渡さない。解決できない id は明確なエラーになる。
2. 状態を変える操作（`move_cell` / `add_instances` / `set_filter` / `add_mark`）のあとは `describe` か `view` で結果を確認する。
3. 撮影は `capture` の戻り値（PNG）か `--out` のファイルを使う。テキストで座標だけ返しても画像を見たと主張しない。
4. `add_mark` の `kind` は `pin` / `note` / `connect`。`connect` は `target`（始点）と `to`（終点）の両方が必要。`target` を省略すると選択中の要素、無ければビュー中央に置く。
5. ページ側のツールが `page not connected` を返したら、タブが開いているか、URL が合っているかを確認する。サーバー側ツール（`marks` / `unmark` / `resolve` / `export` / `pr_comment`）はタブ無しでも動く。

## 安全ルール

- 書き込み・生成・eval は既定で無効。`capabilities` で有効な旗を確認し、403 が返ったら環境変数名をユーザーに伝える（勝手に `.env` を書き換えない）。旗の階層: `STORYCANVAS_ALLOW_WRITE` → `STORYCANVAS_ALLOW_SCAFFOLD` → `STORYCANVAS_ALLOW_CODE_GEN`、eval は `STORYCANVAS_ALLOW_EVAL_PAGE` / `STORYCANVAS_ALLOW_EVAL_NODE`。
- 作成ツールは `dryRun` 既定 true。ユーザーが作成を明示したときだけ `dryRun: false`（CLI は `--write`）にする。書き込み先は許可ルート（既定 `src/stories/generated` / `src/components/generated` / `out`）に限られる。
- `eval_page` は既定で worker（DOM 無し、timeout 時に停止）。要素の確認には `view` / `find` を使う。`STORYCANVAS_EVAL_PAGE_MODE=dom` はメインスレッドを塞ぎ得る明示 opt-in。eval の分離は不信コードを安全に実行する保証ではない。ユーザーが明示的に許可した場合だけ使い、外部へ送信するコードは書かない。
- `export_to_files` / `write_file` は既存ファイルを上書きし得る。既定は overwrite 無効。上書きが必要なら対象パスを提示して承認を得る。
- `pr_comment` は GitHub へ実際に投稿し、取り消せない。必ず `dryRun: true`（CLI は `--dry-run`）で下書きを作り、対象 PR と本文をユーザーへ提示して明示の承認を得てから投稿する。
- `unmark` は注釈を削除する。実行前に id と本文を提示して確認を取る。
- `gh` が未認証なら投稿は失敗する。認証を求めたり、トークンを作成したりしない。
- StoryCanvas の AI は操作専用。物語や文章の生成はできない。求められたら「操作のみ対応」と答える。
- `.env` の API キーは読まない・表示しない。`ai chat` は未設定ならモック応答で動く。

## トラブルシューティング

| 症状 | 原因と対処 |
| --- | --- |
| `page not connected` | タブがその URL を開いていない。dev サーバーとタブを確認する |
| `dev server unreachable` | `--base` / `STORYCANVAS_URL` が違う、またはサーバーが止まっている |
| `Node 22.18 以降が必要です` | Node を更新する |
| `storycanvas: StoryCanvas のリポジトリが見つかりません` | `STORYCANVAS_REPO_DIR` に `mcp/server.mjs` のあるディレクトリを指定する |
| `要素 <id> が見つかりません` | id が古い。`view` / `find` で取り直す |

## やらないこと

- ページやキャンバスの状態を、CLI / MCP 以外の経路（ブラウザの自動操作など）で書き換えない。
- ユーザーの承認なしに PR へ投稿しない。
- ツール定義をこのスキル内で再定義しない。名前と引数は `storycanvas tools` の出力を正とする。
