---
description: StoryCanvas に注釈（pin / note / connect）を追加する
argument-hint: "<kind: pin|note|connect> [対象 id] [接続先 id] [本文]"
---

storycanvas MCP サーバーの `add_mark` ツールを呼び、作成された注釈の id を報告する。

- `$ARGUMENTS` を空白で分割し、先頭を `kind` として渡す（`pin` / `note` / `connect`）。
- `kind` が `pin` のときは対象 id があれば `target` に渡す。省略すると選択中の要素、無ければビュー中央に置く。
- `kind` が `note` のときは本文を `text` に渡す。対象 id があれば `target` に渡す。
- `kind` が `connect` のときは `target`（始点）と `to`（終点）の両方が必須。片方が欠けていたら呼ばずに不足を報告する。
- 本文が指定されていない場合は空の注釈を作らず、何を入れるか確認する。
- 注釈はローカルの `.marks/marks.json` に保存され、リロード後も復元される。GitHub へ投稿するのは `pr_comment` だけ。
