// GitHub Actions での結果の表示。実行の概要ページの表と失敗の内容、ログの折りたたみを作る
const fs = require('fs');

const ON = process.env.GITHUB_ACTIONS === 'true';
const html = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const cell = (s) => html(s).replaceAll('|', '&#124;');
const data = (s) => s.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
const property = (s) => data(s).replaceAll(':', '%3A').replaceAll(',', '%2C');
const LIMIT = 20000;   // 概要は1ステップ 1MB まで。超えると全体が表示されないため、失敗の内容を1本ごとに切る

// 成功した項目も、折りたたんだ形でログに残す
function group(title, text) {
  if (ON) console.log(`::group::${data(title)}\n${text.trimEnd()}\n::endgroup::`);
}

// 失敗を、概要ページの上部にも出す
function annotate({ label, about, failed, broken }) {
  if (ON) console.log(`::error title=${property(`${label} が失敗`)}::${data([about, broken || `${failed} 件の確認が失敗しました`].filter(Boolean).join('\n'))}`);
}

function summarize({ shard, results, known, fixed }) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!ON || !file) return;
  const sum = (key) => results.reduce((n, r) => n + r[key], 0);
  const bad = results.filter((r) => r.failed || r.broken);
  const rows = [...bad, ...results.filter((r) => !bad.includes(r))];
  const lines = [
    `## ${bad.length ? '❌ 失敗あり' : '✅ すべて成功'}${shard ? `(${shard[0]}/${shard[1]} 組目)` : ''}`, '',
    `${results.length} 本のテストで ${sum('passed') + sum('failed') + known.length} 項目を確認: 成功 ${sum('passed')} / 失敗 ${sum('failed')} / 既知の失敗 ${known.length}`, '',
    '| 結果 | 確認する内容 | テスト名 | 成功 | 失敗 | 時間 |', '| --- | --- | --- | ---: | ---: | ---: |',
    ...rows.map((r) => `| ${bad.includes(r) ? '❌ 失敗' : '✅ 成功'}${r.broken && `<br>${cell(r.broken)}`} | ${cell(r.about)} | <code>${cell(r.label)}</code> | ${r.passed} | ${r.failed} | ${r.seconds}秒 |`), '',
  ];
  for (const r of bad) lines.push(`### ❌ ${html(r.label)}`, '', `<pre>${html(r.details.length > LIMIT ? `${r.details.slice(0, LIMIT)}\n(以降はログを参照)` : r.details)}</pre>`, '');
  if (known.length) lines.push('### 既知の失敗(Issue に登録済み。結果には影響しない)', '', ...known.map((n) => `- ${html(n)}`), '');
  if (fixed.length) lines.push('### 直っている既知の失敗(`lib/support.js` の `KNOWN` から外す)', '', ...fixed.map((n) => `- ${html(n)}`), '');
  lines.push('確認した項目の一覧は、ログの「テストを実行」にテストごとに折りたたんであります。', '');
  fs.appendFileSync(file, lines.join('\n'));
}

module.exports = { group, annotate, summarize };
