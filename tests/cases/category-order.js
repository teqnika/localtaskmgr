// カテゴリの並べ替え(#68)。ボタン、続けて押したとき、キーボード操作、保存と復元、「元に戻す」、JSON、2つのタブ、旧版との同時使用、同名のカテゴリ、画面の表示
const fs = require('fs'), path = require('path');
const { FILE, launch, dirUrl, tempDir, OLDEST, oldVersion, shot, openAdd, closeAdd, eq, ok, main } = require('../lib/support');

main(async () => {
  const dir = tempDir('order');
  for (const [n, f] of [['new', FILE], ['old', oldVersion(OLDEST)]]) fs.copyFileSync(f, path.join(dir, n + '.html'));   // 同じ保存先を共有する
  const base = await dirUrl(dir);
  const browser = await launch(); const errors = [];
  const run = async (name, fn, o = {}) => {
    const c = await browser.newContext({ viewport: { width: 1000, height: 900 }, ...o }); c.setDefaultTimeout(5000);
    await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { errors.push(r.request().url()); return r.abort(); });
    c.on('page', (p) => { p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); }); });
    try { await fn(c); } catch (e) { ok(`${name}: 途中で止まらない`, false, String(e.message).split('\n')[0]); } await c.close();
  };
  const ready = async (p) => { await p.waitForSelector('#main:not([hidden])'); await p.evaluate(() => { document.querySelector('#categories').open = true; }); };
  const open = async (c, n = 'new') => { const p = await c.newPage(); await p.goto(`${base}${n}.html`); await ready(p); return p; };
  const shut = async (p) => { const d = p.waitForEvent('close'); await p.close({ runBeforeUnload: true }); await d; };
  const T = (id, categories = []) => ({ id, title: id, due: '', priority: 'mid', memo: '', done: false, createdAt: 1, categories });
  const C = [['k1', '仕事', 'blue'], ['k2', '家', 'pink'], ['k3', '趣味', 'green'], ['k4', '買い物', 'olive']].map(([id, name, color]) => ({ id, name, color }));
  const read = async (p, data) => { await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) }); await p.waitForTimeout(300); };
  const load = (p, categories = C, todos = [T('a', ['k1', 'k3']), T('b')]) => read(p, { version: 1, categories, todos });
  const save = async (p) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#export')]); return fs.readFileSync(await d.path(), 'utf8'); };
  const names = (p) => p.locator('#category-list > li .category-view > p > .tag').allTextContents();
  const tags = (p) => p.locator('#list > li[data-id="a"] .tag').allTextContents();
  const up = (p, n) => p.locator(`[aria-label="カテゴリを上へ: ${n}"]`), down = (p, n) => p.locator(`[aria-label="カテゴリを下へ: ${n}"]`);
  const focused = (p) => p.evaluate(() => document.activeElement.getAttribute('aria-label'));
  const until = (p, want) => p.waitForFunction((w) => [...document.querySelectorAll('#category-list > li .tag')].map((e) => e.textContent).join() === w, want.join()).then(() => true, () => false);
  const add = async (p, n) => { await p.fill('#category-name', n); await p.keyboard.press('Enter'); };
  const rest = (p) => p.waitForTimeout(1600);     // 続けて押したとみなす時間が過ぎるのを待つ

  await run('ボタン', async (c) => {
    let p = await open(c); await load(p);
    eq('最初は追加した順', await names(p), ['仕事', '家', '趣味', '買い物']);
    await up(p, '趣味').click();
    eq('「上へ」で1つ上がり、メッセージとフォーカスが付いてくる', [await names(p), await p.textContent('#message'), await focused(p)], [['仕事', '趣味', '家', '買い物'], '「趣味」を上へ動かしました(4件中2番目)。', 'カテゴリを上へ: 趣味']);
    await rest(p); await down(p, '仕事').click(); const want = ['趣味', '仕事', '家', '買い物'];
    eq('「下へ」で1つ下がる', await names(p), want);
    eq('TODO の行も同じ順になる', await tags(p), ['趣味', '仕事']);
    await openAdd(p); eq('入力画面の選択肢も同じ順になる', await p.locator('#add-categories .option').allTextContents(), want); await closeAdd(p);
    eq('絞り込みも同じ順になる', (await p.locator('#category-filter').evaluate((e) => [...e.querySelectorAll('option, .option')].map((o) => o.textContent))).filter((n) => want.includes(n)), want);
    eq('端のボタンだけ、押せないことを示す', await p.locator('.move').evaluateAll((l) => l.filter((b) => b.getAttribute('aria-disabled') === 'true').map((b) => b.getAttribute('aria-label'))), ['カテゴリを上へ: 趣味', 'カテゴリを下へ: 買い物']);
    await rest(p); await up(p, '趣味').click({ force: true }); eq('一番上で「上へ」を押しても変わらない', [await names(p), await p.textContent('#message')], [want, '「趣味」は一番上にあります。']);
    await p.reload(); await ready(p); eq('再読み込みしても保たれる', await names(p), want);
    await shut(p); p = await open(c); eq('開き直しても保たれる', [await names(p), await tags(p)], [want, ['趣味', '仕事']]);
    await shut(p); p = await c.newPage(); await p.addInitScript(() => localStorage.removeItem('local-todo:data')); await p.goto(`${base}new.html`); await ready(p); eq('localStorage が空でも保たれる', await names(p), want);
    await add(p, '新規'); eq('新しいカテゴリは最後に加わる', await names(p), [...want, '新規']);
  });

  await run('続けて押す', async (c) => {
    const p = await open(c); await load(p); const b = await up(p, '買い物').boundingBox(); await p.mouse.move(b.x + 10, b.y + 10);
    for (let i = 0; i < 3; i++) await p.mouse.click(b.x + 10, b.y + 10);
    eq('同じ場所を続けて押すと、同じカテゴリが上がり続ける', await names(p), ['買い物', '仕事', '家', '趣味']);
    await p.mouse.click(b.x + 10, b.y + 10); eq('一番上に着いた後も、ほかのカテゴリは動かない', await names(p), ['買い物', '仕事', '家', '趣味']);
    await up(p, '家').click(); eq('別の場所のボタンは、すぐに押せる', await names(p), ['買い物', '家', '仕事', '趣味']);
    await rest(p); const d = await up(p, '趣味').boundingBox(); await p.mouse.click(d.x + 10, d.y + 10); await rest(p); await p.mouse.click(d.x + 10, d.y + 10);
    eq('時間を空ければ、その場所にあるカテゴリが動く', await names(p), ['買い物', '家', '仕事', '趣味']);
  });

  await run('キーボード', async (c) => {
    const p = await open(c); await load(p); await p.focus('#category-form button'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    eq('Tab で移れる', await focused(p), 'カテゴリを下へ: 仕事');
    await p.keyboard.press('Enter'); await p.keyboard.press('Space'); eq('Enter とスペースで動き、フォーカスが付いてくる', [await names(p), await focused(p)], [['家', '趣味', '仕事', '買い物'], 'カテゴリを下へ: 仕事']);
    await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); eq('端に着いても、フォーカスは外れず、戻らない', [await names(p), await focused(p)], [['家', '趣味', '買い物', '仕事'], 'カテゴリを下へ: 仕事']);
  });

  await run('元に戻す', async (c) => {
    const p = await open(c); await load(p); await up(p, '買い物').click();
    await p.click('[aria-label="カテゴリを削除: 家"]'); eq('削除しても、残りの順は変わらない', await names(p), ['仕事', '買い物', '趣味']);
    await up(p, '買い物').click(); await p.click('#undo-button'); eq('削除した後に並べ替えても、元の番目に戻る', await names(p), ['買い物', '家', '仕事', '趣味']);
    await p.reload(); await ready(p); eq('再読み込みしても同じ', await names(p), ['買い物', '家', '仕事', '趣味']);
  });

  await run('JSON', async (c) => {
    const p = await open(c); await load(p); const before = await save(p); await up(p, '趣味').click(); await up(p, '仕事').waitFor(); const after = await save(p);
    await read(p, before); eq('古い JSON を読み込んでも、並び順は戻らない', await names(p), ['仕事', '趣味', '家', '買い物']);
    const c2 = await browser.newContext(); const q = await open(c2);
    await read(q, before); await up(q, '買い物').waitFor(); await read(q, after);
    eq('別のブラウザでも、新しい方の並び順になる', await names(q), ['仕事', '趣味', '家', '買い物']);
    await rest(p); await up(p, '趣味').click(); await read(q, await save(p));
    eq('並べ替えだけなら、TODO は「変化なし」と数える', [await names(q), await tags(q), await q.textContent('#message')], [['趣味', '仕事', '家', '買い物'], ['趣味', '仕事'], '2件を読み込みました(新規 0件、更新 0件、変化なし 2件)。']);
    for (const v of [5, 'x', [1, null, 'k4', {}], { k1: 1 }]) {
      const c3 = await browser.newContext(); const r = await open(c3); const data = JSON.parse(before); data.cells['category:order'] = { v, s: [99, 'x'] }; await read(r, data);
      eq(`並び順がおかしな JSON でも読み込める: ${JSON.stringify(v)}`, await names(r), Array.isArray(v) ? ['買い物', '仕事', '家', '趣味'] : ['仕事', '家', '趣味', '買い物']); await c3.close();
    }
    const c4 = await browser.newContext(); const o = await open(c4, 'old'); await read(o, after); eq(`${OLDEST} でも読み込める`, (await names(o)).sort(), ['仕事', '家', '趣味', '買い物'].sort());
    await c2.close(); await c4.close();
  });

  await run('2つのタブと旧版', async (c) => {
    const p = await open(c), q = await open(c); await load(p); await until(q, ['仕事', '家', '趣味', '買い物']);
    await up(p, '買い物').click(); ok('別のタブに届く', await until(q, ['仕事', '家', '買い物', '趣味']));
    const o = await open(c, 'old'); // 並べ替えのない版(1.10.0 まで)では追加順のまま
    eq(`${OLDEST} のタブでも全部見える`, await names(o), await o.locator('.move').count() ? ['仕事', '家', '買い物', '趣味'] : ['仕事', '家', '趣味', '買い物']);
    await add(o, '旧版'); ok(`${OLDEST} のタブで変えても、並び順は残る`, await until(p, ['仕事', '家', '買い物', '趣味', '旧版']));
    await rest(p); await up(p, '旧版').click(); await o.waitForTimeout(300); await add(o, '旧版2');
    const want = ['仕事', '家', '買い物', '旧版', '趣味', '旧版2']; ok('並べ替えと追加の両方が残る', await until(q, want), await names(q));
    await shut(p); await shut(q); await shut(o); const o2 = await open(c, 'old'); await add(o2, '旧版3'); await shut(o2);
    eq('旧版だけで使った後も、並び順は残る', await names(await open(c)), [...want, '旧版3']);
  });

  // 別々の端末に同じ名前のカテゴリがあるとき、並べ替えた後に読み込み合っても、両方とも消えない
  await run('同名', async (c) => {
    const make = async (ids) => { const x = await browser.newContext(); const p = await open(x); await load(p, ids.map((id) => ({ id, name: id.slice(0, 2), color: 'blue' })), [T(ids[0], [ids.find((id) => id.startsWith('同名'))])]); return p; };
    const p = await make(['同名1', 'Aa1', 'Ab1']), q = await make(['Ba2', 'Bb2', '同名2']);
    const before = await save(p); await read(p, await save(q));
    await up(q, '同名').click(); await rest(q); await up(q, '同名').click(); await read(q, before);
    await read(q, await save(p)); await read(p, await save(q));
    for (const [n, x] of [['1', p], ['2', q]]) eq(`端末${n}に1つだけ残り、TODO の割り当ても残る`, [(await names(x)).filter((v) => v === '同名').length, await x.locator('#list .tag').allTextContents()], [1, ['同名', '同名']]);
    eq('順も同じになる', await names(p), await names(q));
    await p.context().close(); await q.context().close();
  });

  const lum = (v) => { const [r, g, b] = v.match(/[\d.]+/g).map((n) => { n /= 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) await run(`表示 ${width} ${colorScheme}`, async (c) => {
    const p = await open(c); await load(p, [...C, { id: 'k5', name: 'とても長いカテゴリの名前'.repeat(4), color: 'olive' }]);
    ok(`横にはみ出さない(${width} ${colorScheme})`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#category-list *')].every((e) => e.getBoundingClientRect().right <= innerWidth)));
    const m = await p.locator('.move').evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(), n = e.closest('li').querySelector('.delete').getBoundingClientRect(); return { size: Math.min(r.width, r.height), x: r.left, line: n.top < r.bottom && n.bottom > r.top, color: getComputedStyle(e).color, bg: getComputedStyle(e).backgroundColor }; }));
    ok(`ボタンは 36px 以上で縦にそろい、「削除」と同じ行に収まる(${width} ${colorScheme})`, m.length === 10 && m.every((e, i) => e.size >= 36 && e.x === m[i % 2].x && e.line), m);
    ok(`アイコンのコントラスト比が 4.5 以上(${width} ${colorScheme})`, m.every((e) => { const [x, y] = [lum(e.color), lum(e.bg)].sort((a, b) => b - a); return (x + 0.05) / (y + 0.05) >= 4.5; }), m);
    await p.locator('#categories').screenshot({ path: process.env.SHOTS ? path.join(process.env.SHOTS, `order-${width}-${colorScheme}.png`) : shot(`order-${width}-${colorScheme}.png`) });
  }, { viewport: { width, height: 900 }, colorScheme });

  eq('コンソールエラーと外部通信がない', errors, []);
});
