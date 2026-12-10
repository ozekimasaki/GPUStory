---
description: StoryCanvas の story 一覧・選択・作成・variant 追加を行う
argument-hint: "[list [storyId] | select <storyId> | create <spec.json> | variant <storyId> <variant.json>]"
---

storycanvas MCP サーバーの `capabilities` / `stories` / `select_story` / `create_story` / `add_story_variant` を使い、`$ARGUMENTS` の操作を行う。

- 引数が空か `list`: `stories` を呼び、id・title・tags・variant 数・描画数を一覧にする。`list <storyId>` ならその 1 件の要約を返す。
- `select <storyId>`: 先に `stories` で存在を確認し、必要なら `variantId` / `theme` / `width` / `locale` を `select_story` に渡す。選択できたセル数を報告する。
- `create <spec.json>`: ファイルを読み、`create_story` を **`dryRun: true`** で呼んで検証結果を提示する。ユーザーが作成を承認したら `dryRun: false` で再実行し、`registered` と、必要なら `mount: 1` の結果を報告する。
- `variant <storyId> <variant.json>`: 対象 story を `stories` で確認し、`add_story_variant` を dryRun 相当の確認（内容提示）→ 承認後に実行する。

安全ルール:

- 書き込みには `STORYCANVAS_ALLOW_WRITE` と `STORYCANVAS_ALLOW_SCAFFOLD` が必要。403 が返ったら必要な環境変数名を伝え、`.env` を勝手に書き換えない。
- 生成できるのは許可ルート（既定 `src/stories/generated`）配下の JSON 仕様、または `STORYCANVAS_ALLOW_CODE_GEN=1` のときの静的 JSX だけ。イベントハンドラや任意コードは生成できない。
- 作成後は dev サーバーが full reload する。`registered: false` のときは `waitMs` を延ばすか、ファイルが生成されているかを確認する。
