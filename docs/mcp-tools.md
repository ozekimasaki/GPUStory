# MCP tool reference

Generated from `contract/tools.json`. Do not edit this reference manually.

Protocol: **2**. Public tools: **30**, including aliases.

Run `node cli/storycanvas.mjs tools` for the same schemas. Tool descriptions and field descriptions below retain the canonical Japanese text.

## Connection and safety

Start the local dev server and open its URL in a browser before calling page tools. CLI and MCP authenticate automatically using the private per-port token in `.storycanvas/`. No model API key is required for an external agent to use MCP.

Write, scaffold, code generation and eval are disabled by default. Check `capabilities` first. GitHub comments default to a dry-run draft; only an explicit `dryRun: false` posts, so show the target and body and obtain explicit approval before doing that. `eval_page` defaults to a DOM-free worker; DOM execution requires explicit opt-in.

## Tools

- [`center_cell`](#center-cell)
- [`focus_cell`](#focus-cell)
- [`move_cell`](#move-cell)
- [`add_instances`](#add-instances)
- [`add_mark`](#add-mark)
- [`set_filter`](#set-filter)
- [`describe_canvas`](#describe-canvas)
- [`view`](#view)
- [`find`](#find)
- [`capture`](#capture)
- [`marks`](#marks)
- [`unmark`](#unmark)
- [`resolve`](#resolve)
- [`export`](#export)
- [`pr_comment`](#pr-comment)
- [`mark`](#mark)
- [`stories`](#stories)
- [`select_story`](#select-story)
- [`export_component`](#export-component)
- [`eval_page`](#eval-page)
- [`capabilities`](#capabilities)
- [`create_story`](#create-story)
- [`add_story_variant`](#add-story-variant)
- [`create_component`](#create-component)
- [`edit_generated_file`](#edit-generated-file)
- [`export_to_files`](#export-to-files)
- [`capture_to_file`](#capture-to-file)
- [`write_file`](#write-file)
- [`eval_node`](#eval-node)
- [`delete_story`](#delete-story)

## center_cell

選択中（または key 指定）のセルをキャンバス全体の中央へ移動する。

```json
{
  "type": "object",
  "properties": {
    "key": {
      "type": "string",
      "description": "インスタンスキー。省略時は選択中のセル"
    }
  }
}
```

## focus_cell

選択中（または key 指定）のセルへカメラを寄せる。セルは動かさない。

```json
{
  "type": "object",
  "properties": {
    "key": {
      "type": "string"
    }
  }
}
```

## move_cell

セルを dx/dy だけ動かす。キャンバス境界の内側にクランプする。

```json
{
  "type": "object",
  "properties": {
    "key": {
      "type": "string"
    },
    "dx": {
      "type": "number"
    },
    "dy": {
      "type": "number"
    }
  },
  "required": [
    "dx",
    "dy"
  ]
}
```

## add_instances

既存ストーリーの variant を複製してセルを増やす。theme/width/locale/count を指定できる。

```json
{
  "type": "object",
  "properties": {
    "storyId": {
      "type": "string"
    },
    "variantId": {
      "type": "string"
    },
    "theme": {
      "type": "string",
      "enum": [
        "light",
        "dark"
      ]
    },
    "width": {
      "type": "number"
    },
    "locale": {
      "type": "string"
    },
    "count": {
      "type": "number",
      "description": "1〜10"
    }
  }
}
```

## add_mark

キャンバスに注釈を置く（pin / note / connect）。.marks/marks.json に永続化し、リロード後も復元される。target 省略時は選択中の要素（無ければビュー中央）。

```json
{
  "type": "object",
  "properties": {
    "kind": {
      "type": "string",
      "enum": [
        "pin",
        "note",
        "connect"
      ]
    },
    "target": {
      "type": "string",
      "description": "view の要素 id"
    },
    "to": {
      "type": "string",
      "description": "connect の終点 id"
    },
    "text": {
      "type": "string"
    }
  },
  "required": [
    "kind"
  ]
}
```

## set_filter

検索クエリとタグフィルタを設定する。

```json
{
  "type": "object",
  "properties": {
    "query": {
      "type": "string"
    },
    "tags": {
      "type": "array",
      "items": {
        "type": "string"
      }
    }
  }
}
```

## describe_canvas

現在の表示状態（件数・境界・選択・フィルタ・注釈数）を返す。読み取り専用。

```json
{
  "type": "object",
  "properties": {}
}
```

## view

StoryCanvas の現在の要素ツリー（id・role・name・text・world rect）を取得する。セル内は depth 8 まで。ノード 2000 件 / 512KB / text 120 文字で打ち切り、その場合は truncated:true と nodeCount を返す。

```json
{
  "type": "object",
  "properties": {
    "rect": {
      "type": "object",
      "description": "world 座標で絞り込む（省略時は全体）",
      "properties": {
        "x": {
          "type": "number"
        },
        "y": {
          "type": "number"
        },
        "width": {
          "type": "number"
        },
        "height": {
          "type": "number"
        }
      }
    }
  }
}
```

## find

view を平坦化し、name/text の部分一致（大文字小文字無視）で要素を検索する。

```json
{
  "type": "object",
  "properties": {
    "query": {
      "type": "string"
    },
    "limit": {
      "type": "number"
    }
  },
  "required": [
    "query"
  ]
}
```

## capture

要素 id または "view" の領域を PNG で撮影して画像コンテンツとして返す。

```json
{
  "type": "object",
  "properties": {
    "target": {
      "type": "string"
    },
    "scale": {
      "type": "number"
    }
  },
  "required": [
    "target"
  ]
}
```

## marks

永続化済みの注釈一覧を返す。

```json
{
  "type": "object",
  "properties": {}
}
```

## unmark

注釈を削除する（メモリと .marks/marks.json の両方）。

```json
{
  "type": "object",
  "properties": {
    "id": {
      "type": "string"
    }
  },
  "required": [
    "id"
  ]
}
```

## resolve

注釈の解決状態を切り替える（.marks/marks.json を更新し、開いているタブの描画も切り替える）。

```json
{
  "type": "object",
  "properties": {
    "id": {
      "type": "string"
    },
    "resolved": {
      "type": "boolean",
      "description": "省略時は true"
    }
  },
  "required": [
    "id"
  ]
}
```

## export

未解決の注釈を markdown にまとめる。PR へ投稿するには pr_comment を使う。

```json
{
  "type": "object",
  "properties": {}
}
```

## pr_comment

export の markdown（または body）を GitHub PR へコメント投稿する。投稿は gh CLI の既存認証経由で行い、トークンは扱わない。dryRun と失敗時は投稿せず下書きを返す。

```json
{
  "type": "object",
  "properties": {
    "pr": {
      "type": [
        "string",
        "number"
      ],
      "description": "PR 番号、owner/repo#123、または PR の URL"
    },
    "repo": {
      "type": "string",
      "description": "owner/repo。省略時は URL から、無ければ gh repo view で推定"
    },
    "body": {
      "type": "string",
      "description": "投稿する本文。省略時は未解決の注釈の markdown"
    },
    "dryRun": {
      "type": "boolean",
      "description": "true なら投稿せず、対象と下書きだけ返す"
    }
  },
  "required": [
    "pr"
  ]
}
```

## mark

キャンバスに注釈を置く（pin / note / connect）。.marks/marks.json に永続化し、リロード後も復元される。target 省略時は選択中の要素（無ければビュー中央）。（add_mark の別名）

```json
{
  "type": "object",
  "properties": {
    "kind": {
      "type": "string",
      "enum": [
        "pin",
        "note",
        "connect"
      ]
    },
    "target": {
      "type": "string",
      "description": "view の要素 id"
    },
    "to": {
      "type": "string",
      "description": "connect の終点 id"
    },
    "text": {
      "type": "string"
    }
  },
  "required": [
    "kind"
  ]
}
```

## stories

登録済みストーリーの一覧（id・variant・対応 theme/width/locale・高さ・キャンバス上の描画数）を返す。読み取り専用。storyId で 1 件に絞れる。

```json
{
  "type": "object",
  "properties": {
    "storyId": {
      "type": "string",
      "description": "指定時はその story だけ返す"
    },
    "includeRendered": {
      "type": "boolean",
      "description": "false でキャンバス上の key 一覧を省略（既定 true）"
    }
  }
}
```

## select_story

story（必要なら variant / theme / width / locale で絞り込み）に一致するキャンバスセルを選択する。

```json
{
  "type": "object",
  "properties": {
    "storyId": {
      "type": "string"
    },
    "variantId": {
      "type": "string",
      "description": "AI 追加セルは base の variantId で一致する"
    },
    "theme": {
      "type": "string",
      "enum": [
        "light",
        "dark"
      ]
    },
    "width": {
      "type": "number"
    },
    "locale": {
      "type": "string"
    }
  },
  "required": [
    "storyId"
  ]
}
```

## export_component

ストーリーをコンポーネントファイルに変換する（既定 react、all:true で全 10 形式）。mode:auto は描画済みセルがあれば live DOM、無ければ JSON spec / snapshot から static。mode:static は保存済み computed style スナップショットを優先し、無ければ JSON spec を使う。ファイル書き込みはしない。

```json
{
  "type": "object",
  "properties": {
    "storyId": {
      "type": "string"
    },
    "formatId": {
      "type": "string",
      "description": "単一形式。省略時 react"
    },
    "formats": {
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "all": {
      "type": "boolean",
      "description": "true なら登録済み全形式"
    },
    "mode": {
      "type": "string",
      "enum": [
        "auto",
        "live",
        "static"
      ],
      "description": "既定 auto。static は描画済み DOM を使わず、保存済み snapshot、無ければ JSON spec を使う"
    }
  },
  "required": [
    "storyId"
  ]
}
```

## eval_page

既定は opaque-origin iframe 内の Blob Worker で JS を実行し、timeout 時に停止する。DOM は無いため要素の確認には view / find を使う。親ページの DOM / localStorage / cookie には触れず、network も CSP で遮断。STORYCANVAS_EVAL_PAGE_MODE=dom は明示 opt-in（iframe と親がメインスレッドを共有するため CPU を塞ぎ得る）。STORYCANVAS_ALLOW_EVAL_PAGE=1 と接続中ページの対応が必要。

```json
{
  "type": "object",
  "properties": {
    "code": {
      "type": "string",
      "description": "AsyncFunction の本体。return した値が JSON で返る"
    },
    "timeoutMs": {
      "type": "number",
      "description": "100〜30000（既定 5000）"
    }
  },
  "required": [
    "code"
  ]
}
```

## capabilities

dev サーバーの能力（フラグ・書込ルート・export 先・接続ページの対応 kind）を返す。読み取り専用。

```json
{
  "type": "object",
  "properties": {}
}
```

## create_story

ストーリーを新規作成する（既定は JSON spec + 汎用レンダラ、tsx は STORYCANVAS_ALLOW_SCAFFOLD=1 と ALLOW_CODE_GEN=1 が必要）。既定 dryRun。書込後は HMR 反映を待ち、mount:true でキャンバスへ配置する。

```json
{
  "type": "object",
  "properties": {
    "spec": {
      "type": "object",
      "description": "StorySpecInput（id は gen- 始まり、variants[].markup は許可タグのみ）"
    },
    "mode": {
      "type": "string",
      "enum": [
        "json",
        "tsx"
      ],
      "description": "既定 json"
    },
    "overwrite": {
      "type": "boolean"
    },
    "dryRun": {
      "type": "boolean",
      "description": "既定 true。false のときだけ書き込む"
    },
    "reload": {
      "type": "boolean",
      "description": "書込後に full reload する（既定 true）"
    },
    "waitMs": {
      "type": "number",
      "description": "反映待ちの上限（既定 2500、最大 15000）"
    },
    "mount": {
      "type": "boolean",
      "description": "反映後に最初の variant をキャンバスへ追加する"
    },
    "mountCount": {
      "type": "number",
      "description": "mount 時のセル数（1〜10）"
    }
  },
  "required": [
    "spec"
  ]
}
```

## add_story_variant

既存の生成ストーリーへ variant を追加する。JSON は spec を検証して再生成、tsx はマーカー間に挿入し構文チェックする。既定 dryRun。

```json
{
  "type": "object",
  "properties": {
    "storyId": {
      "type": "string"
    },
    "variant": {
      "type": "object",
      "description": "StoryVariantInput（tsx では markup 必須）"
    },
    "dryRun": {
      "type": "boolean",
      "description": "既定 true"
    },
    "reload": {
      "type": "boolean",
      "description": "既定 true"
    }
  },
  "required": [
    "storyId",
    "variant"
  ]
}
```

## create_component

React コンポーネントを生成する（STORYCANVAS_ALLOW_WRITE=1 + ALLOW_SCAFFOLD=1 + ALLOW_CODE_GEN=1）。許可 import と静的 JSX のみ。既定 dryRun。

```json
{
  "type": "object",
  "properties": {
    "spec": {
      "type": "object",
      "description": "ComponentSpecInput（name は PascalCase）"
    },
    "overwrite": {
      "type": "boolean"
    },
    "dryRun": {
      "type": "boolean",
      "description": "既定 true"
    },
    "reload": {
      "type": "boolean",
      "description": "既定 true"
    }
  },
  "required": [
    "spec"
  ]
}
```

## edit_generated_file

生成済みファイル（generated ディレクトリ配下の @generated 付き）の内容を置き換える。全書換のみ。既定 dryRun。危険操作のため既定 off。

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "プロジェクト相対パス"
    },
    "content": {
      "type": "string"
    },
    "encoding": {
      "type": "string",
      "enum": [
        "utf8",
        "base64"
      ],
      "description": "既定 utf8"
    },
    "dryRun": {
      "type": "boolean",
      "description": "既定 true"
    }
  },
  "required": [
    "path",
    "content"
  ]
}
```

## export_to_files

export_component の結果をプロジェクト内（既定 out/exports/<story>/<format>/）へ書き出す。書込許可が必要。既定 overwrite:false。mode:auto/static はページが無くても保存済み snapshot、無ければ JSON spec から生成する。

```json
{
  "type": "object",
  "properties": {
    "storyId": {
      "type": "string"
    },
    "formatId": {
      "type": "string"
    },
    "formats": {
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "all": {
      "type": "boolean"
    },
    "mode": {
      "type": "string",
      "enum": [
        "auto",
        "live",
        "static"
      ],
      "description": "既定 auto。ページ未接続時は static（JSON spec の story のみ）"
    },
    "outDir": {
      "type": "string",
      "description": "書き出し先ディレクトリ（許可ルート配下）"
    },
    "overwrite": {
      "type": "boolean",
      "description": "既定 false"
    }
  },
  "required": [
    "storyId"
  ]
}
```

## capture_to_file

capture と同じ PNG を作り、プロジェクト内へファイル保存する。既定は out/captures/。書込許可が必要。

```json
{
  "type": "object",
  "properties": {
    "target": {
      "type": "string",
      "description": "要素 id または \"view\""
    },
    "scale": {
      "type": "number"
    },
    "out": {
      "type": "string",
      "description": "ファイルパス（既定 out/captures/<target>-<timestamp>.png）"
    },
    "overwrite": {
      "type": "boolean",
      "description": "既定 false"
    }
  },
  "required": [
    "target"
  ]
}
```

## write_file

許可ルート（既定 src/stories/generated, src/components/generated, out）配下へファイルを書く。STORYCANVAS_ALLOW_WRITE=1 が必要。シンボリックリンク・.. は拒否。

```json
{
  "type": "object",
  "properties": {
    "path": {
      "type": "string",
      "description": "プロジェクト相対パス（拡張子必須）"
    },
    "content": {
      "type": "string"
    },
    "encoding": {
      "type": "string",
      "enum": [
        "utf8",
        "base64"
      ],
      "description": "既定 utf8"
    },
    "overwrite": {
      "type": "boolean",
      "description": "既定 false"
    }
  },
  "required": [
    "path",
    "content"
  ]
}
```

## eval_node

使い捨ての子プロセス + vm で Node JS を実行し、timeout は SIGKILL で打ち切る。生の require / process / fetch は存在せず、allow で許可した capability API だけ注入する（fs=readText/readDir/stat/exists の読み取り専用、net=allowlist の fetch、os=情報取得、process=限定情報。128MB / 既定 5 秒 / 子プロセス 1 本ずつ直列）。child は廃止され E_DISABLED。vm はセキュリティ境界ではない。STORYCANVAS_ALLOW_EVAL_NODE=1 が必要。

```json
{
  "type": "object",
  "properties": {
    "code": {
      "type": "string",
      "description": "AsyncFunction の本体。return の値が JSON で返る"
    },
    "timeoutMs": {
      "type": "number",
      "description": "1000〜30000（既定 5000）"
    },
    "allow": {
      "type": "array",
      "items": {
        "type": "string",
        "enum": [
          "fs",
          "net",
          "child",
          "os",
          "process"
        ]
      },
      "description": "許可する機能。fs=読み取り専用ファイル, net=allowlist の fetch, os=OS 情報, process=限定 process（child は廃止）"
    }
  },
  "required": [
    "code"
  ]
}
```

## delete_story

生成 story（gen- で始まる JSON/TSX）をファイルごと削除する。STORYCANVAS_ALLOW_WRITE=1 が必要。既定 dryRun:true。手書き story は対象外。

```json
{
  "type": "object",
  "properties": {
    "storyId": {
      "type": "string",
      "description": "gen- で始まる生成 story の id"
    },
    "dryRun": {
      "type": "boolean",
      "description": "既定 true（対象ファイルの確認だけ）"
    },
    "reload": {
      "type": "boolean",
      "description": "削除後に full reload する（既定 true）"
    }
  },
  "required": [
    "storyId"
  ]
}
```

## Error codes

| Name | Code |
| --- | --- |
| INVALID_ARGUMENT | `E_INVALID_ARGUMENT` |
| INVALID_BODY | `E_INVALID_BODY` |
| INVALID_SPEC | `E_INVALID_SPEC` |
| UNKNOWN_TOOL | `E_UNKNOWN_TOOL` |
| NOT_FOUND | `E_NOT_FOUND` |
| ELEMENT_NOT_FOUND | `E_ELEMENT_NOT_FOUND` |
| OUTSIDE_ROOT | `E_OUTSIDE_ROOT` |
| FORBIDDEN_PATH | `E_FORBIDDEN_PATH` |
| FORBIDDEN_ORIGIN | `E_FORBIDDEN_ORIGIN` |
| ALREADY_EXISTS | `E_ALREADY_EXISTS` |
| NOT_GENERATED_FILE | `E_NOT_GENERATED_FILE` |
| DISABLED | `E_DISABLED` |
| TIMEOUT | `E_TIMEOUT` |
| UNSUPPORTED_PROTOCOL | `E_UNSUPPORTED_PROTOCOL` |
| METHOD_NOT_ALLOWED | `E_METHOD_NOT_ALLOWED` |
| TOO_LARGE | `E_TOO_LARGE` |
| UNSUPPORTED_EXT | `E_UNSUPPORTED_EXT` |
| UNKNOWN_FORMAT | `E_UNKNOWN_FORMAT` |
| NO_PAGE | `E_NO_PAGE` |
| PAGE_ERROR | `E_PAGE_ERROR` |
| EXECUTION_FAILED | `E_EXECUTION_FAILED` |
| HTTP_ERROR | `E_HTTP_ERROR` |
| INTERNAL | `E_INTERNAL` |

MCP failures set `isError` and expose the stable code in `_meta["storycanvas/code"]`. Do not parse localized error messages.
