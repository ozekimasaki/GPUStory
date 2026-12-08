---
description: StoryCanvas のキャンバス内を検索してヒットした要素を列挙する
argument-hint: "<検索語> [件数]"
---

storycanvas MCP サーバーの `find` ツールを呼び、結果を報告する。

- `$ARGUMENTS` の最初の語を `query`、2 語目が数値なら `limit` として渡す。
- 戻り値は `{query, total, hits}`。`total` と、表示した `hits` の件数が違う場合はその旨を書く。
- 要素の id が分かったら、`capture` でその要素だけを撮影できる。
