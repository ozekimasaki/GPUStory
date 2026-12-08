# StoryCanvas（Qoder プラグイン）

StoryCanvas の無限キャンバスを Qoder から操作するためのプラグインです。スキル 1 つと MCP サーバー宣言を含みます。ツール定義は StoryCanvas リポジトリの `src/core/tools.ts` にある 1 つのコアをそのまま使い、このプラグインは起動口とスキルだけを持ちます。

## 構成

```text
storycanvas/
├── .qoder-plugin/plugin.json      # マニフェスト
├── .mcp.json                      # MCP サーバー宣言（Qoder 同梱 Node を使用）
├── storycanvas-mcp.mjs            # 起動口（リポジトリの mcp/server.mjs を読む）
├── skills/storycanvas/SKILL.md    # いつ・どう使うかの判断と手順
└── README.md
```

## 前提

- StoryCanvas の dev サーバーが起動している（既定 `http://localhost:5174`）
- その URL をブラウザタブで開いている
- Node 22.18 以降（Qoder 同梱 Node は v24 系なので満たす）
- `pr_comment` を使う場合のみ `gh` の認証済み環境

## 環境変数

`.mcp.json` は `env_vars` で次の 2 つを MCP プロセスへ渡します。どちらも省略可です。

| 変数 | 用途 |
| --- | --- |
| `STORYCANVAS_URL` | dev サーバーの URL（既定 `http://localhost:5174`） |
| `STORYCANVAS_REPO_DIR` | `mcp/server.mjs` のあるディレクトリ。プラグインをリポジトリ外へコピーした場合に設定 |

`storycanvas-mcp.mjs` は `STORYCANVAS_REPO_DIR` → プラグインの親ディレクトリ → cwd の順に `mcp/server.mjs` を探します。

## スキル単体で使う

MCP を登録せずスキルだけ置きたい場合は、`skills/storycanvas/` ディレクトリを Qoder のスキル置き場（`<QODER_CONFIG_DIR>/skills/` など）へコピーします。スキルは CLI（`node cli/storycanvas.mjs`）と MCP のどちらでも同じ操作ができるように書いてあります。

## 導入

1. このディレクトリを ZIP 化する（ZIP 直下に `.qoder-plugin/plugin.json` があること。`.DS_Store` や `__MACOSX` を含めない）。
2. Qoder の Extensions 画面からローカル Plugin ZIP として読み込む。
3. プラグインを有効化し、MCP サーバー `storycanvas` が一覧に出ること、スキル `storycanvas` が見えることを確認する。

## 未検証

- 実際の Qoder へのインストールと有効化（静的検証のみ実施）
- MCP サーバーが Qoder 上で起動し、ツールが一覧に出ること
- スキルが意図したタイミングで発火すること
