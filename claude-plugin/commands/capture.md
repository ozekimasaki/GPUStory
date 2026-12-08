---
description: StoryCanvas の表示全体または指定要素を PNG で撮影する
argument-hint: "[view | 要素 id] [scale]"
---

storycanvas MCP サーバーの `capture` ツールを呼び、返った画像をそのまま表示する。

- `$ARGUMENTS` の最初の語を `target` として渡す（`view` か、`find` / `view` で得た要素 id）。空なら `view`。
- 2 語目が数値なら `scale` として渡す。
- 戻り値の `width` / `height` と、`view` か要素 id かを一言添える。
- id が解決できない場合はエラーをそのまま伝え、推測で撮り直さない。
