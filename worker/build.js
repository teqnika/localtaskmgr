// Cloudflare Workers 版の画面を作る。公開の前に wrangler が動かす(wrangler.jsonc の build)。
// index.html は書き換えず、保存先の名前、新しい版の確認、一部の文だけを差し替えたものを page.gen.js に書く。
// 差し替える場所が見つからなければ止める。index.html を直したときに、気付かずに壊れた画面を公開しないため
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const sha256 = (text, encoding) => createHash('sha256').update(text).digest(encoding);

function buildPage() {
  let html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8').replaceAll('\r\n', '\n');
  const client = readFileSync(join(__dirname, 'client.js'), 'utf8').replaceAll('\r\n', '\n');
  const find = (text, from = 0) => {
    const at = html.indexOf(text, from);
    if (at < 0) throw new Error(`index.html に「${text.trim()}」がありません`);
    return at;
  };
  const once = (from, to) => {
    if (html.indexOf(from, find(from) + 1) >= 0) throw new Error(`index.html に「${from.trim()}」が2つ以上あります`);
    html = html.replace(from, () => to);
  };
  // from から、その後の最初の to の直前までを差し替える
  const between = (from, to, text) => {
    const start = find(from);
    html = html.slice(0, start) + text + html.slice(find(to, start));
  };

  // 新しい版の確認の代わりに、サーバーとの同期を入れる
  between('  // ---- 新しい版の確認 ----\n', '  // ---- 起動 ----\n', `${client}\n`);
  once('    checkForUpdate();\n  }\n  start();', '    startSync();\n  }\n  start();');
  once("    $('update-check').checked = updateOn();\n", '');
  if (/updateOn|updateAbort|'update-check'|checkForUpdate|claim\(/.test(html)) throw new Error('新しい版の確認の処理が残っています');
  once('  function save() {\n', '  function save() {\n    scheduleSync();\n');
  between('<h2 id="update-heading">', '    </section>', [
    '<h2 id="update-heading">サーバーとの同期</h2>',
    '      <p id="sync-user" style="overflow-wrap: anywhere"></p>',
    '      <p id="sync-status">サーバーに接続しています。</p>\n',
  ].join('\n'));
  once('データはこのブラウザ内にだけ保存されます。閲覧データを消すと失われるため、必要に応じて書き出してください。',
    'データはサーバーと、このブラウザの両方に保存されます。念のため、ときどき書き出してください。');
  once('概算。ほかの HTML ファイルの分を含むことがあります)', '概算)');

  // ブラウザの保存先を、サインインした人ごとに分ける。同じブラウザで別の人がサインインしても、TODO が混ざらないようにする
  html = html.replace(/'local-todo([^'\n]*)'/g, "(STORE_NAME + '$1')").replaceAll('`local-todo:', '`${STORE_NAME}:');
  once("<script>\n'use strict';\n", [
    "<script>\n'use strict';",
    "const SERVER_USER = document.querySelector('meta[name=\"t4sk-user\"]').content;",
    "const SERVER_BUILD = document.querySelector('meta[name=\"t4sk-build\"]').content;",
    "const STORE_NAME = 'local-' + 'todo@' + encodeURIComponent(SERVER_USER);\n",
  ].join('\n'));
  if (/['"`]local-todo/.test(html)) throw new Error('サインインした人ごとに分けていない保存先が残っています');

  const start = find('<script>') + '<script>'.length;
  if (html.indexOf('<script', start) >= 0) throw new Error('index.html の <script> は1つだけにしてください');
  const hash = sha256(html.slice(start, find('</script>', start)), 'base64');
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${hash}'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'`;
  between('<meta http-equiv="Content-Security-Policy"', '\n', `<meta http-equiv="Content-Security-Policy" content="${csp}">`);
  // 公開した画面を区別する番号。開いたままの古い画面が、新しい画面のデータを上書きしないようにするために使う
  const build = sha256(html, 'hex').slice(0, 16);
  once('<title>', `<meta name="t4sk-user" content="">\n<meta name="t4sk-build" content="${build}">\n<title>`);
  return { html, build, csp: `${csp}; frame-ancestors 'none'` };
}

module.exports = buildPage;
if (require.main === module) writeFileSync(join(__dirname, 'page.gen.js'), `export default ${JSON.stringify(buildPage())};\n`);
