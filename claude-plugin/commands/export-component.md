---
description: 表示中の story を 10 形式のコンポーネントコードとして書き出す
argument-hint: "<storyId> [formatId | all] [outDir]"
---

storycanvas MCP サーバーの `export_component`（と必要なら `export_to_files`）を使い、`$ARGUMENTS` の story を書き出す。

- 1 語目を `storyId` として `stories` で存在確認する。未指定なら `stories` の描画済み story を候補として提示する。
- 2 語目が形式 id なら `formatId`、`all` なら `all: true` として渡す。形式 id は `capabilities` か `export_component` の戻り（`listExportFormats` 相当）で確認する。
- 既定はプレビュー（`export_component` の戻りをファイルごとに提示）に留める。3 語目かユーザーの指示で保存先が示されたときだけ `export_to_files` を呼ぶ。
- 保存には `STORYCANVAS_ALLOW_WRITE` が必要。既定の保存先は `out/exports/<storyId>/<formatId>/`。既存ファイルは既定で上書きしない（`overwrite: false`）。

報告:

- 生成した形式 id、ファイル数、各ファイルのパスと行数程度の要約を返す。コード全文を会話へ貼り付けない（ファイルを開けば読める）。
- 対象セルが未描画だった場合は「この variant のセルが描画されていません」という note をそのまま伝える。
