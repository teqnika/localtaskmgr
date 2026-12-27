// フッタの著作権表示、版番号、コミット番号、「最新版を確認」とリポジトリへのリンク
const fs = require('fs'), path = require('path');
const { SOURCE: source, VERSION, launch, dirUrl, tempDir, shot, ok, eq, main, fillAdd, submitAdd } = require('../lib/support');
// 公開時に書き込まれるため、空でも書き込み済みでもよい。確認では、この行だけを置き換えた複製を開く
const LINE = /const APP_COMMIT = '[^']*';/.exec(source)?.[0];

main(async () => {
  const dir = tempDir('footer');
  const url = `${await dirUrl(dir)}index.html`;
  ok('APP_COMMIT の定数は1か所で、空か7〜40桁の16進数', /'([0-9a-f]{7,40})?'/.test(LINE) && source.split(LINE).length === 2 && source.match(/APP_COMMIT\s*=/g).length === 1);
  const browser = await launch();
  const errors = [], requests = [];
  const open = async (commit, opts = {}) => {
    const file = path.join(dir, 'index.html');
    fs.writeFileSync(file, source.replace(LINE, () => `const APP_COMMIT = ${JSON.stringify(commit).replaceAll('<', '\\u003c')};`));
    const c = await browser.newContext(opts); c.setDefaultTimeout(8000);
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(String(e))); p.on('request', (r) => { if (r.url() !== url) requests.push(r.url()); }); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); });
    await p.goto(url); await p.waitForSelector('#main:not([hidden])');
    return p;
  };
  const full = '0123456789abcdef0123456789abcdef01234567';
  for (const [label, commit, shown] of [
    ['7桁', 'abc1234', 'abc1234'], ['40桁', full, '0123456'], ['大文字', 'ABC1234', 'ABC1234'],
    ['空', '', '開発版'], ['6桁', 'abc123', '開発版'], ['41桁', full + '0', '開発版'], ['16進数以外', 'abc123g', '開発版'],
    ['前後に空白', ' abc1234', '開発版'], ['末尾に改行', 'abc1234\n', '開発版'], ['HTML', '<img src=x onerror=alert(1)>', '開発版'],
  ]) {
    const p = await open(commit); const text = await p.textContent('footer');
    ok(`コミット番号 ${label}`, text === `© 2026 3x4and2 ・ v${VERSION} (${shown}) ・ 最新版を確認 ・ GitHub` && await p.locator('footer img').count() === 0, text);
    await p.context().close();
  }
  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) {
    const p = await open('abc1234', { viewport: { width, height: 640 }, colorScheme }); const tag = `${width}px ${colorScheme}`;
    const contrast = await p.evaluate(() => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      // 本文とリンクの文字の、低いほう
      return Math.min(...['footer', 'footer a'].map((q) => { const [a, b] = [getComputedStyle(document.querySelector(q)).color, getComputedStyle(document.body).backgroundColor].map(lum).sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); }));
    });
    ok(`${tag} コントラスト比 ${contrast.toFixed(2)}`, contrast >= 4.5);
    // 「元に戻す」と通知を同時に出し、最後までスクロールする
    for (let i = 0; i < 8; i++) { await fillAdd(p, '#add-title', 'TODO' + i); await submitAdd(p); }
    await p.click('[aria-label="削除: TODO0"]');
    await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from('{') });
    await p.waitForFunction(() => document.querySelector('#notices').textContent); await p.waitForTimeout(100);
    await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(100);
    const at = await p.evaluate(() => {
      const f = document.querySelector('footer').getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(document.querySelector('footer'));
      return {
        dock: document.querySelector('#dock').getBoundingClientRect().top, undo: !document.querySelector('#undo').hidden, top: f.top, bottom: f.bottom,
        position: getComputedStyle(document.querySelector('footer')).position, last: document.querySelector('.page').lastElementChild.tagName,
        wide: document.documentElement.scrollWidth, right: range.getBoundingClientRect().right,
      };
    });
    ok(`${tag} 通知と「元に戻す」の表示中も、最後までスクロールすれば読める`, at.undo && at.top >= 0 && at.bottom <= at.dock, JSON.stringify(at));
    ok(`${tag} 本文の最後にあり、固定されず、横にはみ出さない`, at.position === 'static' && at.last === 'FOOTER' && at.wide <= width && at.right <= width, JSON.stringify(at));
    await p.screenshot({ path: shot(`footer-${width}-${colorScheme}.png`) });
    await p.context().close();
  }
  // 「最新版を確認」とリポジトリへのリンク。新しいタブで開き、opener と referrer を渡さない。表示しただけでは通信しない
  {
    const p = await open('abc1234');
    const links = await p.locator('footer a').evaluateAll((a) => a.map((x) => [x.textContent, x.getAttribute('href'), x.target, x.rel]));
    eq('リンクは CHANGELOG.md と GitHub の2つだけで、新しいタブに開き、opener と referrer を渡さない', links, [['最新版を確認', 'https://github.com/teqnika/localtaskmgr/blob/main/CHANGELOG.md', '_blank', 'noopener noreferrer'], ['GitHub', 'https://github.com/teqnika/localtaskmgr', '_blank', 'noopener noreferrer']]);
    await p.focus('footer a'); const ring = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
    ok('キーボードでリンクを選べ、フォーカス表示がある', await p.evaluate(() => document.activeElement.matches('footer a')) && ring !== 'none', ring);
    await p.waitForTimeout(300);
    ok('表示しただけでは外部へ通信しない', requests.length === 0, requests.join());
    await p.context().close();
  }
  // 保存データと更新の判定に使わない
  const p = await open('abc1234'); await fillAdd(p, '#add-title', '保存'); await submitAdd(p); await p.waitForTimeout(300);
  const stored = await p.evaluate(() => new Promise((done) => { const q = indexedDB.open('local-todo', 1); q.onsuccess = () => { const s = q.result.transaction('kv').objectStore('kv').getAll(); s.onsuccess = () => { q.result.close(); done(JSON.stringify([s.result, { ...localStorage }])); }; }; }));
  ok('保存データにコミット番号を含まない', stored.includes('保存') && !stored.includes('abc1234'));
  let downloads = 0; p.on('download', () => downloads++);
  const file = path.join(dir, 'index.html'); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace("'abc1234'", "'def5678'").replace('"abc1234"', '"def5678"'));
  await p.reload(); await p.waitForSelector('#main:not([hidden])'); await p.waitForTimeout(400);
  ok('コミット番号だけが変わっても、自動書き出しは動かない', (await p.textContent('footer')).includes('def5678') && downloads === 0 && (await p.textContent('#notices')) === '' && (await p.textContent('#list')).includes('保存'));
  ok('コンソールエラーなし', errors.length === 0, errors.join('\n'));
});
