// Claude Code の Stop フック: 最後の返事が英語になっていたら止めて、日本語で書き直させる。
// 使い方は同じフォルダの README.md を参照。
//
// 入力: 標準入力の JSON(Claude Code が渡す last_assistant_message / transcript_path / stop_hook_active)
// 出力: 英語と判定したときだけ {"decision":"block","reason":"..."} を標準出力に書く(それ以外は何も出さない)
//
// 判定: コードブロック・インラインコード・URL・パス・引用行(> で始まる行)は数えない。
//       段落ごと(と全体)に、ラテン文字が MIN_LATIN 字以上で、日本語の割合が MAX_JA_RATIO 未満なら英語とみなす。
//       短い返事は見ない。
//
// 環境変数(任意):
//   JAPANESE_REPLY_OFF=1             … 判定を止める(翻訳など、わざと英語で返してほしいとき)
//   JAPANESE_REPLY_MIN_LATIN=120     … 英語とみなす最小のラテン文字数
//   JAPANESE_REPLY_MAX_JA_RATIO=0.25 … 日本語の割合がこれ未満なら英語とみなす
//   JAPANESE_REPLY_REASON=...        … 書き直しを頼む文(口調の指定などを足したいとき)
const fs = require('fs');

const MIN_LATIN = Number(process.env.JAPANESE_REPLY_MIN_LATIN || 120);
const MAX_JA_RATIO = Number(process.env.JAPANESE_REPLY_MAX_JA_RATIO || 0.25);
const REASON = process.env.JAPANESE_REPLY_REASON
  || '最後の返事が英語になっています。同じ内容を日本語で書き直して返してください（コード・コマンド・識別子は原文のままでOK）。';

function readStdin() {
  try { return fs.readFileSync(0, 'utf8'); } catch { return ''; }
}

// transcript(JSONL) から最後の assistant のテキストを取り出す(last_assistant_message が無いときの予備)
function lastAssistantFromTranscript(path) {
  try {
    const lines = fs.readFileSync(path, 'utf8').trim().split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      let rec;
      try { rec = JSON.parse(lines[i]); } catch { continue; }
      if (rec.type === 'user' && !Array.isArray(rec.message?.content)) return '';
      if (rec.type !== 'assistant') continue;
      const content = rec.message?.content;
      const text = Array.isArray(content)
        ? content.filter((c) => c.type === 'text').map((c) => c.text).join('\n')
        : String(content || '');
      if (text.trim()) return text;
    }
  } catch { /* 読めなければ判定しない */ }
  return '';
}

// 英語でも問題ない部分(コード・URL・パス・引用)を取り除く
function stripNonProse(text) {
  return text
    .replace(/```[\s\S]*?```/g, '\n')
    .replace(/~~~[\s\S]*?~~~/g, '\n')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(?:[A-Za-z]:)?[\\/]?(?:[\w.\-]+[\\/])+[\w.\-]*/g, ' ')
    .split('\n')
    .filter((line) => !/^\s*>/.test(line))
    .join('\n');
}

function isEnglish(paragraph) {
  const latin = (paragraph.match(/[A-Za-z]/g) || []).length;
  if (latin < MIN_LATIN) return false;
  const ja = (paragraph.match(/[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/g) || []).length;
  return ja / (ja + latin) < MAX_JA_RATIO;
}

function main() {
  if (process.env.JAPANESE_REPLY_OFF === '1') return;
  let input = {};
  try { input = JSON.parse(readStdin().replace(/^\uFEFF/, '') || '{}'); } catch { return; }
  if (input.stop_hook_active) return; // 書き直した返事はもう一度止めない(無限ループ防止)

  const message = input.last_assistant_message
    || (input.transcript_path ? lastAssistantFromTranscript(input.transcript_path) : '');
  if (!message) return;

  const prose = stripNonProse(message);
  if (prose.split(/\n\s*\n/).some(isEnglish) || isEnglish(prose)) {
    process.stdout.write(JSON.stringify({ decision: 'block', reason: REASON }));
  }
}

main();
