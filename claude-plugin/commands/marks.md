---
description: StoryCanvas の注釈を一覧する。解決・削除・Markdown 出力も行う
argument-hint: "[list | resolve <id> | unmark <id> | export]"
---

storycanvas MCP サーバーの該当ツールを呼び、結果を報告する。

- `$ARGUMENTS` が空または `list` なら `marks` を呼び、未解決／解決済みの件数と一覧を示す。
- `resolve <id>` なら `resolve` を呼ぶ。再オープン（未解決に戻す）場合は `resolved: false` を渡す。
- `unmark <id>` なら `unmark` を呼ぶ。削除は元に戻せないので、実行前に対象の id と本文を提示して確認を取る。
- `export` なら `export` を呼び、返った Markdown をそのまま出力する。
