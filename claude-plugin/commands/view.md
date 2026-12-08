---
description: StoryCanvas の現在のキャンバス状態と表示範囲を取得する
argument-hint: "[x,y,w,h で表示範囲を絞る]"
---

storycanvas MCP サーバーの `view` ツールを呼び、結果をそのまま報告する。

- 引数 `$ARGUMENTS` が `x,y,w,h` の形なら `rect` として渡す。空なら全体を渡す。
- `view` は `{updatedAt, canvas, view}` の JSON を返す。要素ツリーの要約と、絞り込んだ範囲内の要素を説明すること。
- dev サーバー（既定 `http://localhost:5174`）と、そのページを開いたブラウザタブが必要。`page not connected` が出たらタブが開いているか確認する。
