// タイトルとメモの URL のリンク化。外部には接続せず、遷移先は route で差し替える
const fs = require('fs');
const { SOURCE, launch, appUrl, eq, ok, main, closeAdd, openEdit } = require('../lib/support');
// 1.3.0 から、40文字(スキームを含む)を超える URL は、ホストまでは残して後ろを省き「…」を付けて表示する(#32)。元の URL は title に入る
const short = (u) => { const host = /^https?:\/\/[^/?#]*/i.exec(u)[0].length; return u.length <= 40 || host >= u.length ? u : `${u.slice(0, Math.max(host, 39))}…`; };
// 表示される文字: 本文の中の URL を、順に短い表示に置き換えたもの
const shownText = (text, urls) => { let out = '', at = 0; for (const u of urls) { const i = text.indexOf(u, at); out += text.slice(at, i) + short(u); at = i + u.length; } return out + text.slice(at); };

main(async () => {
  const APP = await appUrl();
  const browser = await launch(); const errors = [];
  const ctx = async (o = {}) => {
    const c = await browser.newContext({ viewport: { width: 1000, height: 700 }, ...o }); c.setDefaultTimeout(5000); c.hits = [];
    await c.route((u) => /^https?:$/.test(u.protocol) && u.href !== APP, (r) => { c.hits.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: '<title>stub</title>' }); });
    c.on('page', (p) => { p.on('dialog', (d) => d.accept()); p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); }); }); return c;
  };
  const open = async (c) => { const p = await c.newPage(); await p.goto(APP); await p.waitForSelector('#main:not([hidden])'); return p; };
  const T = (id, o = {}) => ({ id, title: id, due: '', priority: 'mid', memo: '', done: false, createdAt: 1, categories: [], ...o });
  const load = async (p, todos) => { await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, categories: [], todos })) }); await p.waitForFunction(() => /読み込みました/.test(document.querySelector('#message').textContent)); };

  // ---- URL の範囲 ----
  const E = 'https://example.com';
  const cases = [
    [`前 ${E} 後`, [E]], [`${E}/a と http://example.org/b?c=d#e、${E}/f。`, [`${E}/a`, 'http://example.org/b?c=d#e', `${E}/f`]],
    [`(${E}/a_(b))を見る。`, [`${E}/a_(b)`]], [`「${E}/a」`, [`${E}/a`]], [`(${E}/a)`, [`${E}/a`]], [`『${E}/a』”${E}/b”`, [`${E}/a`, `${E}/b`]], [`"${E}/a" '${E}/b' <${E}/c>`, [`${E}/a`, `${E}/b`, `${E}/c`]],
    ...['.', ',', ';', ':', '!', '?', '...', '?!'].map((x) => [`${E}/a${x}`, [`${E}/a`]]), [`${E}/a.html, 次`, [`${E}/a.html`]],
    [`${E}/aを見る`, [`${E}/a`]], [`${E}を見る`, [E]], [`${E}:8080です`, [`${E}:8080`]], [`見て${E}/a`, [`${E}/a`]],
    [`${E}/%E6%97%A5%E6%9C%AC?q=%20a`, [`${E}/%E6%97%A5%E6%9C%AC?q=%20a`]], [`${E}/a?x=1&y=2;z,w`, [`${E}/a?x=1&y=2;z,w`]],
    [`${E}/a,${E}/b;${E}/c`, [`${E}/a`, `${E}/b`, `${E}/c`]], [`${E}/web/2020/${E}/x`, [`${E}/web/2020/${E}/x`]], [`[表示](${E}/a) (${E}/b)(${E}/c)`, [`${E}/a`, `${E}/b`, `${E}/c`]],
    [`${E}(旧)と${E}(old)`, [E, E]], [`${E}/a[1]と${E}/b]`, [`${E}/a[1]`, `${E}/b`]], ['HTTPS://Example.com/A', ['HTTPS://Example.com/A']], ['http://[::1]:3000/a http://localhost:3000/', ['http://[::1]:3000/a', 'http://localhost:3000/']],
    [`一行目\n${E}/a\n${E}/b`, [`${E}/a`, `${E}/b`]], [`🎉${E}/a🎉`, [`${E}/a`]],
    ['javascript:alert(1) data:text/html,x file:///etc/passwd ftp://example.com www.example.com example.com mailto:a@example.com', []],
    ['https://user@example.com https://user:pw@example.com/a https://google.com@evil.example/ https://a,b@evil.example https://google.com%40x@evil.example', []], [`${E}/@user/a@b`, [`${E}/@user/a@b`]],
    ['https://google.com%2eevil.example/ https://google.com%2Fa.evil.example/x https://%65xample.com http://a.com%00', []], [`${E}/a%2eb?q=%2f#%41 ${E}?a=%20 ${E}#%20`, [`${E}/a%2eb?q=%2f#%41`, `${E}?a=%20`, `${E}#%20`]], [`${E},100%です`, [E]],
    ['https:// https://. https:///a http://? https://example.com:99999/ https://a%zz/ xhttps://example.com', []], ['<img src=x onerror=alert(1)><a href="javascript:alert(1)">x</a>', []],
  ];
  let c = await ctx(); let p = await open(c);
  await load(p, cases.map(([text], i) => T(`t${i}`, { title: `t${i}`, memo: text })));
  const memos = await p.locator('.item').evaluateAll((x) => Object.fromEntries(x.map((n) => { const m = n.querySelector('.memo'); return [n.dataset.id, { text: m.textContent, kinds: [...new Set([...m.querySelectorAll('*')].map((e) => e.tagName))].join(), links: [...m.querySelectorAll('a')].map((a) => [a.textContent, a.href, a.target, a.rel, a.getAttribute('title')]) }]; })));
  cases.forEach(([text, want], i) => { const m = memos[`t${i}`]; const orig = m.links.map((l) => l[4] ?? l[0]);
    ok(`範囲: ${JSON.stringify(text).slice(0, 90)}`, JSON.stringify(orig) === JSON.stringify(want) && m.text === shownText(text, want) && ['', 'A'].includes(m.kinds)
      && m.links.every(([t, h, target, rel, title], k) => t === short(orig[k]) && title === (t === orig[k] ? null : orig[k]) && h === new URL(orig[k]).href && target === '_blank' && rel === 'noopener noreferrer'), JSON.stringify(m)); });
  await p.waitForTimeout(500); eq('表示しただけでは外部へ通信しない', c.hits, []);
  ok('先読みを促す要素がなく、CSP は版の確認の1か所のほかに緩んでいない', await p.evaluate(() => !document.querySelector('link[rel*=pre], link[rel=dns-prefetch]') && document.querySelector('meta[http-equiv=Content-Security-Policy]').content === "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src https://raw.githubusercontent.com/teqnika/localtaskmgr/main/version.json"));
  await c.close();

  // ---- 操作 ----
  c = await ctx(); p = await open(c); const title = `題名 ${E}/one と ${E}/two`, memo = `メモ(${E}/three)`;
  await load(p, [T('a', { title, memo, createdAt: 9 }), T('b', { title: 'b', createdAt: 5 })]);
  const status = () => p.locator('[data-id=a] .status').innerText();
  const [pop] = await Promise.all([c.waitForEvent('page'), p.click('[data-id=a] .title a >> nth=0')]); await pop.waitForLoadState();
  eq('クリックで新しいタブに開き、opener と referrer を渡さず、状態は変わらない', [pop.url(), await pop.evaluate(() => [window.opener, document.referrer]), await status(), c.hits], [`${E}/one`, [null, ''], 'Open', [`${E}/one`]]); await pop.close();
  const link = p.locator('[data-id=a] .title a').nth(1); await link.evaluate((n) => { window.menu = null; addEventListener('contextmenu', (e) => { window.menu = e.defaultPrevented; }); }); await link.click({ button: 'right' }); eq('右クリックは通常のメニューで、状態は変わらない', [await p.evaluate(() => window.menu), await status()], [false, 'Open']); await p.keyboard.press('Escape');
  await p.focus('[data-id=a] .status'); await p.keyboard.press('Tab'); const f = () => p.evaluate(() => document.activeElement.href ?? document.activeElement.id); const first = await f(); const ring = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  const [pop2] = await Promise.all([c.waitForEvent('page'), p.keyboard.press('Enter')]); await pop2.waitForLoadState(); eq('Tab で選べて、Enter で開く', [first, ring, pop2.url()], [`${E}/one`, 'solid', `${E}/one`]); await pop2.close();
  await p.evaluate(() => { window.kept = document.activeElement; }); const q = await open(c); const other = (s) => q.locator('[data-id=a]').locator(s);
  await q.click('[data-id=b] .status'); await other('.status').click({ button: 'right' }); await p.waitForTimeout(500);
  eq('別タブの変更で再描画し、行が動いても同じリンクにフォーカスが残る', [await f(), await p.evaluate(() => window.kept === document.activeElement), await status()], [`${E}/one`, true, 'Closed']);
  await openEdit(q.locator('[data-id=a] button.reveal')); eq('編集フォームは元の文字のまま', [await q.inputValue('.edit input[type=text]'), await q.inputValue('.edit textarea')], [title, memo]);
  await q.fill('.edit input[type=text]', `変更 ${E}/one`); await q.locator('.edit button[type=submit]').click(); await p.waitForTimeout(500);
  eq('タイトルが変わってリンクが作り直されても、同じ行き先にフォーカスが残る', [await p.locator('[data-id=a] .title').textContent(), await f()], [`変更 ${E}/one`, `${E}/one`]);
  await p.keyboard.press('n'); eq('リンクにフォーカスがあるとき n キーが動く', [await f(), await p.inputValue('#add-title'), await p.locator('#add-dialog[open]').count()], ['add-title', '', 1]); await closeAdd(p);
  await p.fill('#search', 'example.com/three'); eq('検索は元の文字で一致する', await p.locator('.item').count(), 1); await p.fill('#search', '');
  const data = await p.evaluate(() => JSON.parse(localStorage.getItem('local-todo:data')).todos.find((t) => t.id === 'a')); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#export')]); const j = JSON.parse(fs.readFileSync(await d.path(), 'utf8')).todos.find((t) => t.id === 'a');
  eq('保存データと JSON は元の文字のまま', [data.title, data.memo, j.title, j.memo], [`変更 ${E}/one`, memo, `変更 ${E}/one`, memo]); await c.close();

  // ---- 双方向制御文字 ----
  c = await ctx(); p = await open(c); const marks = ['202E', '202B', '2067', '200F', '202D']; const url = `${E}/moc.elgoog//:sptth`;
  await load(p, marks.map((m) => T(m, { title: `x${String.fromCharCode(parseInt(m, 16))}${url} y`, memo: `א ${String.fromCharCode(parseInt(m, 16))}${url} ב` })));
  for (const m of marks) {
    const r = await p.locator(`[data-id="${m}"] a`).evaluateAll((x) => x.map((a) => { const n = a.firstChild; const at = [...n.data].map((_, i) => { const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 1); return g.getBoundingClientRect().left; }); return [n.data, at.every((v, i) => !i || v > at[i - 1])]; }));
    eq(`U+${m} が前にあっても、URL は本来の順に左から並ぶ`, r, [[url, true], [url, true]]);
  }
  await c.close();

  // ---- 見た目 ----
  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) {
    c = await ctx({ viewport: { width, height: 700 }, colorScheme }); p = await open(c); const long = `${E}/${'a'.repeat(600)}`; await load(p, [T('a', { title: `x ${long}`, memo: long }), T('b', { title: `x ${long}`, memo: long, done: true })]);
    const r = await p.evaluate(() => { const lum = (v) => { const [r, g, b] = v.match(/[\d.]+/g).map((n) => { n /= 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; const bg = lum(getComputedStyle(document.querySelector('.list')).backgroundColor);
      return { wide: document.documentElement.scrollWidth, links: [...document.querySelectorAll('.item a')].map((a) => { const x = lum(getComputedStyle(a).color); return [(Math.max(x, bg) + 0.05) / (Math.min(x, bg) + 0.05), Math.max(...[...a.getClientRects()].map((q) => q.right)), getComputedStyle(a).textDecorationLine]; }) }; });
    ok(`${width}px ${colorScheme} 折り返してはみ出さず、close の行も 4.5:1 以上で下線がある`, r.wide <= width && r.links.length === 4 && r.links.every(([k, right, u]) => k >= 4.5 && right <= width && u === 'underline'), JSON.stringify(r)); await c.close();
  }

  // ---- 長い文字列 ----
  c = await ctx(); p = await open(c); const N = 20000;
  for (const [name, text] of [['閉じかっこ付きの URL の連続', 'https://a.co/x)'.repeat(N)], ['カンマ区切りの URL', 'https://a.co/x,'.repeat(N)], ['末尾の記号の連続', E + '/' + '.'.repeat(300000) + 'x'], ['開きかっこの連続', E + '/' + '('.repeat(300000)], ['https:// の連続', 'https://'.repeat(N * 2)], ['http の連続', 'http'.repeat(N * 4)], ['@ の連続', 'https://a@'.repeat(N)], ['日本語', 'あ'.repeat(300000)]]) {
    const src = SOURCE; const from = src.indexOf('  const URL_CHAR ='), to = src.indexOf('  // 内容が同じなら作り直さず');
    const [ms, n] = await p.evaluate(([code, t]) => { const find = new Function(code + '; return findLinks;')(); const at = performance.now(); const l = find(t); return [performance.now() - at, l.length]; }, [src.slice(from, to), text]);
    ok(`長い文字列: ${name}(${text.length}字、${n}個、${Math.round(ms)}ms)`, ms < 1000, String(ms));
  }
  await c.close();
  ok('コンソールとページのエラーなし', errors.length === 0, errors.join(' | '));
});
