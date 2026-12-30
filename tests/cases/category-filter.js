// カテゴリのチェックボックスでの絞り込み(#63)。複数選択、保存と復元、カテゴリの削除、キーボード操作、2つのタブ、旧版との行き来、画面の表示
const fs = require('fs'), path = require('path');
const { FILE, launch, dirUrl, tempDir, OLDEST, oldVersion, shot, filterBy, filteredBy, eq, ok, main } = require('../lib/support');

main(async () => {
  const dir = tempDir('filter');
  for (const [n, f] of [['new', FILE], ['old', oldVersion(OLDEST)]]) fs.copyFileSync(f, path.join(dir, n + '.html'));   // 同じ保存先を共有する
  const base = await dirUrl(dir);
  const browser = await launch(); const errors = [];
  const run = async (name, fn, o = {}) => {
    const c = await browser.newContext({ viewport: { width: 1000, height: 800 }, ...o }); c.setDefaultTimeout(5000);
    await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { errors.push(r.request().url()); return r.abort(); });
    c.on('page', (p) => { p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); }); });
    try { await fn(c); } catch (e) { ok(`${name}: 途中で止まらない`, false, String(e.message).split('\n')[0]); } await c.close();
  };
  const ready = (p) => p.waitForSelector('#main:not([hidden])');
  const open = async (c, n = 'new') => { const p = await c.newPage(); await p.goto(`${base}${n}.html`); await ready(p); return p; };
  const shut = async (p) => { const d = p.waitForEvent('close'); await p.close({ runBeforeUnload: true }); await d; };
  const T = (id, categories = [], o = {}) => ({ id, title: id, due: '', priority: 'mid', memo: '', done: false, createdAt: 1, categories, ...o });
  const C = [{ id: 'k1', name: '仕事', color: 'blue' }, { id: 'k2', name: '家', color: 'pink' }, { id: 'k3', name: '趣味', color: 'green' }];
  const ALL = [T('a', ['k1']), T('b', ['k2']), T('ab', ['k1', 'k2']), T('c', ['k3'], { done: true }), T('none')];
  const load = async (p, todos = ALL, categories = C) => { await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, categories, todos })) }); await p.waitForTimeout(300); };
  const titles = async (p) => (await p.locator('#list .title').allTextContents()).sort();
  const look = async (p) => [await filteredBy(p), await titles(p)];
  const cell = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('local-todo:data')).cells['settings:category']?.v);
  const box = (p, name) => p.locator('#category-filter').getByLabel(name, { exact: true });
  const clear = (p) => p.locator('#category-filter-clear');
  const every = ['a', 'ab', 'b', 'c', 'none'];

  await run('複数選択', async (c) => {
    let p = await open(c);
    eq('カテゴリがなければ表示しない', await p.locator('#category-filter').isVisible(), false);
    await load(p);
    eq('カテゴリの順に並び、最後に「カテゴリなし」', await p.locator('#category-filter .option').allTextContents(), ['仕事', '家', '趣味', 'カテゴリなし']);
    eq('最初は何も選ばず、すべて表示する', [await look(p), await clear(p).isDisabled()], [[[], every], true]);
    await box(p, '家').check(); eq('1つ選ぶ', [await look(p), await cell(p)], [[['家'], ['ab', 'b']], 'id:k2']);
    await box(p, '趣味').check(); eq('2つ選ぶと、どれかに当てはまるものを表示する', await look(p), [['家', '趣味'], ['ab', 'b', 'c']]);
    await box(p, 'カテゴリなし').check(); await box(p, '仕事').check(); eq('「カテゴリなし」も一緒に選べる', await look(p), [['仕事', '家', '趣味', 'カテゴリなし'], every]);
    await box(p, '仕事').uncheck(); await box(p, '家').uncheck();
    const want = [['趣味', 'カテゴリなし'], ['c', 'none']]; eq('外したものだけが消える', await look(p), want);
    await p.reload(); await ready(p); eq('再読み込みしても保たれる', await look(p), want);
    await shut(p); p = await open(c); eq('開き直しても保たれる', await look(p), want);
    await p.locator('input[name=filter][value=open]').check({ force: true }); eq('状態の絞り込みと併用できる', await titles(p), ['none']);
    await p.locator('input[name=filter][value=all]').check({ force: true }); await p.fill('#search', 'c'); eq('検索と併用できる', await titles(p), ['c']); await p.fill('#search', '');
    await clear(p).click(); eq('「すべて外す」で戻り、フォーカスは先頭のチェックボックスに移る', [await look(p), await cell(p), await clear(p).isDisabled(), await box(p, '仕事').evaluate((e) => e === document.activeElement)], [[[], every], 'all', true, true]);
    await filterBy(p, '家', '趣味'); await p.locator('#list > li[data-id="ab"] .tag', { hasText: '仕事' }).click(); eq('行のカテゴリを押すと、それだけになる', await look(p), [['仕事'], ['a', 'ab']]);
    await shut(p);
  });

  await run('親子との組み合わせ', async (c) => {
    const p = await open(c); await load(p); await p.locator('#list > li[data-id="ab"] .split').click(); await p.fill('#split-lines', '子1\n子2'); await p.click('#split-form button[type=submit]');
    await p.locator('#list > li', { hasText: '子2' }).locator('.title').click(); await p.locator('.edit').getByLabel('仕事', { exact: true }).uncheck(); await p.locator('.edit').getByLabel('家', { exact: true }).uncheck(); await p.locator('.edit').getByLabel('趣味', { exact: true }).check(); await p.click('.edit button[type=submit]');
    const rows = () => p.locator('#list > li').evaluateAll((l) => l.map((e) => `${e.querySelector('.title').textContent}${e.classList.contains('child') ? '(子)' : ''}`));
    await filterBy(p, '仕事', '趣味'); const all = await rows(), at = all.indexOf('ab');
    eq('親と子がどちらも条件に合えば、子は親のすぐ下に並ぶ', [all.length, all.slice(at + 1, at + 3).sort()], [5, ['子1(子)', '子2(子)']]);
    await box(p, '仕事').uncheck(); eq('親が条件から外れると、子はほかの TODO と同じ段に並ぶ', (await rows()).sort(), ['c', '子2']);
  });

  await run('キーボード', async (c) => {
    const p = await open(c); await load(p); await p.focus('#sort');
    const at = () => p.evaluate(() => { const e = document.activeElement; return e.closest('.option')?.textContent ?? e.textContent; });
    const seen = []; for (let i = 0; i < 4; i++) { await p.keyboard.press('Tab'); await p.keyboard.press('Space'); seen.push(await at()); }
    eq('Tab と Space で順に選べ、フォーカスは動かない', [seen, await filteredBy(p)], [['仕事', '家', '趣味', 'カテゴリなし'], ['仕事', '家', '趣味', 'カテゴリなし']]);
    await p.keyboard.press('Space'); await p.keyboard.press('Tab'); eq('最後に「すべて外す」へ移る', await at(), 'すべて外す');
    await p.keyboard.press('Enter'); eq('Enter で外せる', [await filteredBy(p), await at()], [[], '仕事']);
  });

  await run('カテゴリの変更と削除', async (c) => {
    const p = await open(c), q = await open(c); await load(p); await q.waitForFunction(() => document.querySelectorAll('#list > li').length === 5);
    await filterBy(p, '仕事', '家', 'カテゴリなし'); eq('ほかのタブの絞り込みは変えない', await filteredBy(q), []);
    await q.evaluate(() => { document.querySelector('#categories').open = true; });
    await box(p, 'カテゴリなし').focus();
    await q.click('[aria-label="カテゴリを削除: 仕事"]'); await p.waitForFunction(() => document.querySelectorAll('#category-filter .option').length === 3);
    eq('別のタブで削除したカテゴリだけが外れ、フォーカスは残る', [await look(p), await box(p, 'カテゴリなし').evaluate((e) => e === document.activeElement)], [[['家', 'カテゴリなし'], ['a', 'ab', 'b', 'none']], true]);
    await box(p, 'カテゴリなし').uncheck(); await box(p, '趣味').check(); await p.evaluate(() => { document.querySelector('#categories').open = true; });
    await p.click('[aria-label="カテゴリを削除: 趣味"]'); eq('選んだ一部を削除すると、残りで絞り込む', [await look(p), await p.textContent('#message')], [[['家'], ['ab', 'b']], '削除したカテゴリを絞り込みから外しました。']);
    await p.click('[aria-label="カテゴリを削除: 家"]'); eq('最後の1つを削除すると、すべて表示し、欄を隠す', [await titles(p), await cell(p), await p.textContent('#message'), await p.locator('#category-filter').isVisible()], [every, 'all', 'カテゴリの絞り込みがなくなり、すべてのカテゴリを表示します。', false]);
    await p.click('#undo-button'); eq('元に戻すと、欄にも戻る', await p.locator('#category-filter .option').allTextContents(), ['家', 'カテゴリなし']);
  });

  await run(`旧版 ${OLDEST} との行き来`, async (c) => {
    let o = await open(c, 'old'); await load(o); await filterBy(o, '家'); await shut(o);
    let p = await open(c); eq(`${OLDEST} で選んだカテゴリを引き継ぐ`, await look(p), [['家'], ['ab', 'b']]);
    await filterBy(p, '仕事'); await shut(p); o = await open(c, 'old'); eq(`1つだけなら ${OLDEST} でもそのまま使える`, await look(o), [['仕事'], ['a', 'ab']]);
    await filterBy(o, 'カテゴリなし'); await shut(o); p = await open(c); eq(`${OLDEST} の「カテゴリなし」を引き継ぐ`, await look(p), [['カテゴリなし'], ['none']]);
    for (const [names, shown] of [[['仕事', '家'], ['a', 'ab', 'b']], [['仕事', 'カテゴリなし'], ['a', 'ab', 'none']]]) {
      await filterBy(p, ...names); await shut(p); o = await open(c, 'old');
      eq(`複数(${names.join('、')})も、${OLDEST} でそのまま使える`, await look(o), [names, shown]);
      await shut(o); p = await open(c); eq('新しい版に戻しても、選択、TODO、カテゴリは残る', [await look(p), await p.textContent('#count'), await p.locator('#category-filter .option').count()], [[names, shown], '未完了 4件 ・ 完了 1件 ・ 期限切れ 0件', 4]);
    }
  });

  const lum = (v) => { const [r, g, b] = v.match(/[\d.]+/g).map((n) => { n /= 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) await run(`表示 ${width} ${colorScheme}`, async (c) => {
    const p = await open(c); await load(p, ALL, [...C, { id: 'k4', name: 'とても長いカテゴリの名前'.repeat(4), color: 'olive' }]); await filterBy(p, '仕事', 'カテゴリなし');
    ok(`横にはみ出さない(${width} ${colorScheme})`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#category-filter *')].every((e) => e.getBoundingClientRect().right <= innerWidth)));
    const ratios = await p.locator('#category-filter .option').evaluateAll((l) => l.map((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]));
    ok(`文字のコントラスト比が 4.5 以上(${width} ${colorScheme})`, ratios.every(([f, b]) => { const [x, y] = [lum(f), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) >= 4.5; }), ratios);
    ok(`どのチェックボックスにも枠線がある(${width} ${colorScheme})`, await p.locator('#category-filter .option').evaluateAll((l) => l.every((e) => parseFloat(getComputedStyle(e).borderTopWidth) >= 1)));
    const heights = await p.locator('#category-filter .option').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height)); ok(`押す範囲の高さが 44px 以上(${width} ${colorScheme})`, heights.every((h) => h >= 44), heights);
    await p.screenshot({ path: process.env.SHOTS ? path.join(process.env.SHOTS, `filter-${width}-${colorScheme}.png`) : shot(`filter-${width}-${colorScheme}.png`) });
  }, { viewport: { width, height: 800 }, colorScheme });

  eq('コンソールエラーと外部通信がない', errors, []);
});
