// どの確認でも使う準備: 対象と旧版の取り出し、一時フォルダー、ブラウザ、http サーバー、結果の集計
const { execFileSync } = require('child_process');
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..', '..');
const FILE = path.resolve(process.env.TODO_FILE || path.join(ROOT, 'index.html'));   // 確認する対象
const HTTP = process.argv.includes('--http');
const OLD_COMMITS = { '1.0': 'a17b964f52c4bd3fd643c01cc6197c38104addad', '1.1.0': 'ab748dd8f71e05c2dd49515cf49f99635277e62c', '1.2.0': '2fcfae2347b1eb7de34adc73a35f21a6bfe58834', '1.2.1': '4053478886db401b6e2c22a292ee16215a4a972b', '1.3.0': '8bee2bafe34907b972613fa8e414d60b76b5af36', '1.4.0': '8310487cc25446ee54dc3dc8c691340198c013dc', '1.5.0': 'e72953a5f499b8cedc206b600486fa138d480ed9', '1.5.1': '8092f6c1f4ca39d8c585fd299dd3027763ae64e5', '1.5.2': '4b2fb3f854acfc8292b98675b2d37e3c484938f6', '1.5.3': 'd64fb263450bf40e12ec3fe36699d468c196f1c3', '1.6.0': 'b61877ea50034f04a7e3c977531c5d726fd823e0', '1.6.1': '81718e4c1ec3670a57f1c48312fa966f59b806fc', '1.8.0': '960d679c24698c475d4a01aeaf514722a0ecbf92', '1.9.0': '5574a688703b9ccafcf6049810cac9ef3cb08a77', '1.10.0': '29acd8224dd441a2098c1b1d3fab6588b659a74c', '1.11.0': '4546e96888f464ed85cfb76961a026928e9144d1' };
// 直すまで失敗すると分かっている確認。実際の値まで同じときだけ、既知の失敗として数える。flaky はときどきだけ失敗するもので、成功しても「直っています」と表示しない
const KNOWN = [
  { from: '1.0', name: '[同じ ID の両方を 1.0 で削除] 両方とも復活しない: localStorage が削除前', got: '[["T-1","T-2"],["カテゴリ"]]', issue: 9 },
];

function stop(message) {
  console.error(message);
  process.exit(2);
}

// ブラウザの作業ファイルも含めて1か所にまとめ、終了時に消す
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-'));
process.env.TMPDIR = process.env.TMP = process.env.TEMP = TMP;
process.on('exit', () => {
  try { fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { console.error(`一時フォルダーを消せません: ${TMP}(${e.code})`); }
});

let playwright;
try { playwright = require('playwright'); } catch (e) {
  if (e.code !== 'MODULE_NOT_FOUND') throw e;
  stop('Playwright が見つかりません。tests フォルダーで npm install と npx playwright install chromium を実行してください。');
}
// Playwright が exit のときにブラウザを止めるので、中断でも必ず exit を通す
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.on(signal, () => process.exit(code));

if (!fs.existsSync(FILE)) stop(`確認する対象がありません: ${FILE}`);
const SOURCE = fs.readFileSync(FILE, 'utf8');
const VERSION = /const APP_VERSION = '([^']+)';/.exec(SOURCE)?.[1] ?? stop(`APP_VERSION が見つかりません: ${FILE}`);

// 新しい版の確認(#47)。ほかの確認では、通信せずに今の版を返すモックにし、初回の案内だけを画面から除く。update-check は quiet を使わない
const UPDATE_URL = 'https://raw.githubusercontent.com/teqnika/t4sk/main/version.json';
const OLD_UPDATE_URL = 'https://raw.githubusercontent.com/teqnika/localtaskmgr/main/version.json';   // 1.11.0 以前の版が確認する、名前を変える前の URL
const UPDATE_INFO = '新しい版があるかを、1日1回 GitHub に確かめます。そのとき IP アドレス、時刻、ブラウザの種類などが GitHub に伝わります。止めるには、下の「更新の確認」のチェックを外してください。';
async function quiet(context) {
  await context.addInitScript(([urls, version, info]) => {
    const real = window.fetch;
    window.fetch = function (input, ...rest) { return urls.includes(String(input?.url ?? input)) ? Promise.resolve(new Response(JSON.stringify({ version }))) : real.call(this, input, ...rest); };
    document.addEventListener('DOMContentLoaded', () => {
      const box = document.getElementById('notices');
      const drop = () => { for (const n of [...box.children]) if (n.firstElementChild?.textContent === info) n.remove(); };
      if (box) { drop(); new MutationObserver(drop).observe(box, { childList: true }); }
    });
  }, [[UPDATE_URL, OLD_UPDATE_URL], VERSION, UPDATE_INFO]);
  return context;
}

const tempDir = (name) => fs.mkdtempSync(path.join(TMP, `${name}-`));
const shot = (name) => path.join(TMP, name);

// 公開済みの旧版を git の履歴から取り出し、そのパスを返す
function oldVersion(version) {
  const file = path.join(TMP, `todo-${version}.html`);
  if (fs.existsSync(file)) return file;
  const commit = OLD_COMMITS[version] ?? stop(`旧版は ${Object.keys(OLD_COMMITS).join(' / ')} から選んでください: ${version}`);
  try {
    fs.writeFileSync(file, execFileSync('git', ['-C', ROOT, 'show', `${commit}:index.html`], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }));
  } catch (e) {
    stop([
      `旧版 ${version}(コミット ${commit.slice(0, 7)})の index.html を git の履歴から取り出せません。`,
      '  浅い clone の場合: git fetch --unshallow',
      '  ZIP で入手した場合: git clone でリポジトリを取得し直す',
      `  git の出力: ${String(e.stderr || e.message).trim()}`,
    ].join('\n'));
  }
  return file;
}

const closers = [];
async function launch(options, { real } = {}) {
  let browser;
  try { browser = await playwright.chromium.launch(options); } catch (e) {
    // channel を指定した呼び出しは、起動できない場合も呼び出し側で続ける
    if (options?.channel || !e.message.includes("Executable doesn't exist")) throw e;
    stop(`Chromium が見つかりません。tests フォルダーで npx playwright install chromium を実行してください。\n  ${e.message.split('\n')[0]}`);
  }
  closers.push(() => browser.close());
  if (real) return browser;
  const make = browser.newContext.bind(browser);
  browser.newContext = async (...a) => quiet(await make(...a));
  return browser;
}

// respond(パス) が返す HTML を 127.0.0.1 で配信し、末尾が / の URL を返す
async function serve(respond) {
  const server = http.createServer((q, res) => {
    const body = respond(q.url);
    res.writeHead(body === undefined ? 404 : 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(body);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  closers.push(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}/`;
}

const fileUrl = (file) => pathToFileURL(file).href;
const appUrl = async () => (HTTP ? serve((url) => (url === '/' ? fs.readFileSync(FILE) : undefined)) : fileUrl(FILE));
// フォルダーの中の HTML を開くための URL。末尾は /
const dirUrl = async (dir) => (HTTP ? serve((url) => {
  const file = path.join(dir, path.basename(url));
  return url !== '/' && fs.existsSync(file) ? fs.readFileSync(file) : undefined;
}) : `${fileUrl(dir)}/`);

// 1.3.0 から、追加の入力欄はモーダル(#add-dialog)の中にある。#add-open がない旧版では、どれも欄を直接操作する
const openAdd = async (p) => { if (await p.locator('#add-open').count() && !await p.locator('#add-dialog').evaluate((d) => d.open)) await p.click('#add-open'); };
// 入力を残したまま閉じ、一覧を操作できるようにする
const closeAdd = async (p) => { if (await p.locator('#add-dialog[open]').count()) await p.keyboard.press('Escape'); };
const inAdd = async (p, fn) => { await openAdd(p); await fn(); await closeAdd(p); };
const fillAdd = (p, sel, value) => inAdd(p, () => p.fill(sel, value));
// Enter で追加する。検証エラーで開いたままなら閉じる
const submitAdd = (p) => inAdd(p, () => p.press('#add-title', 'Enter'));

// 1.3.0 から、編集はタイトル(カテゴリは名前)を押して開く。「編集」ボタン(.reveal)は Tab で移ったときだけ見える。
// button は「編集」ボタンの locator。旧版ではボタンを押す。タイトルにリンクがあれば、利用者と同じくキーボードで開く
const openEdit = async (button) => {
  const b = button.and(button.page().locator('button'));
  if (!await b.evaluate((e) => e.classList.contains('reveal'))) return b.click();
  const target = b.locator('xpath=ancestor::li[1]').locator('.view .title, .category-view > p').first();
  if (await target.locator('a').count()) { await b.focus(); return b.press('Enter'); }
  return target.click();
};

// カテゴリの絞り込みを、指定した表示名だけにする(1.9.0 からはチェックボックス、旧版は選択欄)。names が空なら「すべて」
const filterBy = async (p, ...names) => {
  const box = p.locator('#category-filter');
  if (await box.evaluate((e) => e.tagName === 'SELECT')) return box.selectOption({ label: names[0] ?? 'すべて' });
  if (await p.locator('#category-filter-clear').isEnabled()) await p.click('#category-filter-clear');
  for (const name of names) await box.getByLabel(name, { exact: true }).check();
};
// 絞り込みで選んでいるカテゴリの表示名
const filteredBy = (p) => p.locator('#category-filter').evaluate((e) => (e.tagName === 'SELECT' ? [...e.selectedOptions].map((o) => o.textContent).filter((n) => n !== 'すべて') : [...e.querySelectorAll('.option:has(input:checked)')].map((o) => o.textContent)));

const result = { passed: 0, failed: [], known: [], fixed: [], crashed: false };
let from = '';                    // 更新元の旧版を選ぶ確認で使う
const setFrom = (version) => { from = version; };

function ok(name, passed, detail = '', got) {
  const known = KNOWN.find((k) => k.name === name && k.from === from);
  if (passed) {
    result.passed++;
    if (known && !known.flaky) result.fixed.push(`${name}(Issue #${known.issue})`);
    console.log(`OK   ${name}`);
    return;
  }
  const isKnown = known !== undefined && known.got === got;
  if (isKnown) result.known.push(`${name}(Issue #${known.issue})`);
  else result.failed.push(name);
  console.log(`${isKnown ? '既知' : 'FAIL'} ${name} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
}

function eq(name, got, want) {
  const [x, y] = [JSON.stringify(got), JSON.stringify(want)];
  ok(name, x === y, `\n  期待: ${y?.slice(0, 700)}\n  実際: ${x?.slice(0, 700)}`, x);
}

// 確認の本体を実行し、後始末と集計をする
async function main(body) {
  try {
    await body();
    if (!result.passed && !result.failed.length) throw new Error('確認が1件も実行されていません');
  } catch (e) {
    result.crashed = true;
    console.log(`FAIL 途中で止まりました\n  ${String(e.stack).replaceAll('\n', '\n  ')}`);
  }
  for (const close of closers.reverse()) await Promise.resolve(close()).catch(() => {});
  if (process.env.TODO_TEST_RESULT) fs.writeFileSync(process.env.TODO_TEST_RESULT, JSON.stringify(result));
  console.log(`\n成功 ${result.passed} / 失敗 ${result.failed.length}${result.known.length ? ` / 既知の失敗 ${result.known.length}` : ''}${result.crashed ? ' / 途中で停止' : ''}`);
  for (const name of result.fixed) console.log(`既知の失敗が直っています: ${name}`);
  process.exitCode = result.crashed ? 2 : result.failed.length ? 1 : 0;
}

const chromium = { launchPersistentContext: async (...a) => quiet(await playwright.chromium.launchPersistentContext(...a)) };

module.exports = { FILE, HTTP, SOURCE, VERSION, TMP, UPDATE_URL, UPDATE_INFO, chromium, launch, serve, fileUrl, appUrl, dirUrl, tempDir, shot, oldVersion, setFrom, ok, eq, main, openAdd, closeAdd, inAdd, fillAdd, submitAdd, openEdit, filterBy, filteredBy };
