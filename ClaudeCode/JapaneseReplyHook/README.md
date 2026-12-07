# 日本語で話しているのに英語で返事される問題の対策（Claude Code フック）

日本語で会話しているのに、Claude Code が英語で返事してしまうことがあります。
特に、英語のツール出力（`git push`・`curl`・テスト結果など）が続いた直後の報告で起きやすいです。

ここでは2つを組み合わせて防ぎます。

| | 仕組み | 役目 |
|---|---|---|
| 1 | 設定 `"language": "japanese"` | 毎回「日本語で返事して」という指示がモデルに渡る（公式の設定） |
| 2 | Stop フック `japanese-reply-stop.js` | 1 をすり抜けて最後の返事が英語になったとき、止めて日本語で書き直させる（安全ネット） |

## 必要なもの

- Claude Code
- Node.js（スクリプトは標準ライブラリだけで動きます。`npm install` は不要）

## 設定のしかた（Claude Code に頼む）

このフォルダの `japanese-reply-stop.js` をダウンロードしてから、Claude Code に次のように頼むと設定してくれます。
`<ダウンロードした場所>` は自分の環境に置き換えてください。

```text
<ダウンロードした場所>/japanese-reply-stop.js を ~/.claude/scripts/ にコピーして、
~/.claude/settings.json に次の2つを追加して。既にある設定やフックは消さずに残してね。
・"language": "japanese"
・hooks.Stop に、node でこのスクリプトを実行するコマンドフック(timeout 10秒)
追加したら、英語の文と日本語の文をスクリプトに流して、英語のときだけ止まるか試して。
```

設定は次に Claude Code を起動したときから効きます（起動中なら `/hooks` を一度開くと読み込まれます）。

## 設定のしかた（自分で書く）

1. `japanese-reply-stop.js` を `~/.claude/scripts/` に置く（Windows なら `%USERPROFILE%\.claude\scripts\`）
2. `~/.claude/settings.json` に次を足す。`hooks.Stop` が既にあるときは、その配列の中にフックを1つ追加する（置き換えない）

```json
{
  "language": "japanese",
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"$HOME/.claude/scripts/japanese-reply-stop.js\"",
            "shell": "bash",
            "timeout": 10
          }
        ]
      }
    ]
  }
}
```

Windows で Git Bash を入れていない場合は、PowerShell で動かします。

```json
{
  "type": "command",
  "command": "node \"$env:USERPROFILE\\.claude\\scripts\\japanese-reply-stop.js\"",
  "shell": "powershell",
  "timeout": 10
}
```

## 動作確認

英語の文と日本語の文をスクリプトに流して、英語のときだけ止まるかを見ます（bash の例）。

```bash
echo '{"last_assistant_message":"I pushed both repositories and confirmed that the deployment succeeded. The production URL now returns HTTP 200 and there is nothing else left to do."}' \
  | node ~/.claude/scripts/japanese-reply-stop.js
# → {"decision":"block","reason":"最後の返事が英語になっています。…"} が出れば OK

echo '{"last_assistant_message":"両方プッシュしたよ。デプロイも成功して、本番URLも200が返ってきたよ。"}' \
  | node ~/.claude/scripts/japanese-reply-stop.js
# → 何も出なければ OK
```

## どう判定しているか

- 返事から、コードブロック・インラインコード・URL・ファイルパス・引用行（`>` で始まる行）を取り除く
- 段落ごとに数えて、**ラテン文字が 120 字以上**で、**日本語（かな・漢字）の割合が 25% 未満**なら英語とみなす
- 短い返事（`Done.` など）は見ない
- 英語と判定したら `{"decision":"block","reason":"…"}` を返す。Claude Code はこの `reason` を受け取って、日本語で書き直す
- 書き直した返事はもう一度止めない（`stop_hook_active` を見て無限ループを防ぐ）

## 調整（環境変数）

`settings.json` の `"env"` に書くか、Claude Code を起動する前に設定します。

| 変数 | 既定値 | 意味 |
|---|---|---|
| `JAPANESE_REPLY_OFF` | （なし） | `1` で判定を止める。翻訳など、わざと英語で返してほしいとき用 |
| `JAPANESE_REPLY_MIN_LATIN` | `120` | 英語とみなす最小のラテン文字数 |
| `JAPANESE_REPLY_MAX_JA_RATIO` | `0.25` | 日本語の割合がこれ未満なら英語とみなす |
| `JAPANESE_REPLY_REASON` | 「最後の返事が英語になっています。…」 | 書き直しを頼む文。口調の指定などを足したいときに変える |

## 注意

- 英語の返事は、止まる前に一度画面に出ます。そのすぐ後に日本語の書き直しが続きます
- 見ているのは**最後の返事だけ**です。ツールを呼ぶ前の途中の一言が英語でも止めません
- `~/.claude/settings.json` に書くと、すべてのプロジェクトで効きます
- 止まるたびに書き直しの分だけトークンを使います（英語になったときだけ）

## もっと強くしたいとき

ツールを使うたびに「返事は日本語で」と差し込む PostToolUse フックを足すと、さらに英語が出にくくなるという報告があります。
ただし、ツールを呼ぶたびに数十トークン増えます。

## 参考にした記事

- [Claude Opus 5.5 の返事が英語になりがちだったので Claude Code のフック機能でこの問題を解決してみた（DevelopersIO）](https://dev.classmethod.jp/articles/claude-code-hooks-prevent-english-reply/)
- [Claude Code で日本語の設定が効かず返事が英語になるとき（SmartScope）](https://smartscope.blog/blog/claude-code-language-setting-not-working-responding-english-2026/)
- [Claude Code Hooks（公式ドキュメント）](https://code.claude.com/docs/en/hooks)
