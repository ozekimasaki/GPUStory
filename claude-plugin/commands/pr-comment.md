---
description: StoryCanvas の注釈を GitHub PR にコメントとして投稿する
argument-hint: "<PR 番号または URL> [本文]"
---

storycanvas MCP サーバーの `pr_comment` ツールを呼ぶ。**投稿は取り消せないので、必ず次の順序で進める。**

1. `dryRun` を省略するか `dryRun: true` で呼ぶ。ツールの既定は下書きで、投稿しない。対象 PR と本文をそのままユーザーに提示する。
2. ユーザーが「この内容で投稿して」と明示するまで、`dryRun: false` で呼ばない。
3. 承認後に `dryRun: false` で呼んで投稿し、戻り値の `{posted, repo, pr, url}` を報告する。

補足:

- `$ARGUMENTS` の最初の語を `pr` として渡す（番号でも URL でも可）。2 語目以降があれば `body` として渡す。
- `body` を省略すると未解決の注釈から本文を組み立てる。生成された本文は必ず一度目視で確認する。
- `repo` は省略時に `gh` から自動検出する。別リポジトリへ投稿する場合だけ `owner/name` で指定する。
- `gh` が未認証の場合は投稿できない。エラー内容をそのまま伝え、認証を求めない。
