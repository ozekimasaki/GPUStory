---
description: 自然言語の指示で StoryCanvas のセルを操作する（移動・フォーカス・整列・複製・フィルタ）
argument-hint: "<指示>"
---

storycanvas MCP サーバーの AI 操作ツール（`center_cell` / `focus_cell` / `move_cell` / `add_instances` / `set_filter` / `describe_canvas`）を使い、`$ARGUMENTS` の指示をキャンバスへ反映する。

手順:

1. まず `describe_canvas` を呼び、現在の選択・ズーム・フィルタ・セル数を確認する。
2. 対象が曖昧なときは `view` で要素 id を特定してから操作する。id を推測しない。
3. 指示に対応するツールを呼ぶ。主な対応:
   - 中央に寄せる → `center_cell`
   - 拡大して注目させる → `focus_cell`
   - 位置を動かす → `move_cell`
   - 同じセルを複製する → `add_instances`
   - 絞り込みを掛ける／解除する → `set_filter`
4. 実行後に `describe_canvas` をもう一度呼び、意図どおり変わったことを確認して報告する。

やらないこと:

- 物語やテキストの生成はしない（StoryCanvas の AI は操作専用）。求められたら「操作のみ対応」と答える。
- 破壊的な操作（`unmark`、PR への投稿）はこのコマンドでは行わない。
