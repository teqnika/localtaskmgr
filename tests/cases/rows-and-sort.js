// 一覧の行の操作と並び順: カテゴリのタグで絞り込む(#30)、タイトルとカテゴリ名を押して編集する(#31)、長い URL の短い表示(#32)、
// 並び順の初期値(#33)。旧版 1.1.0 と 1.2.1 で保存した並び順と、旧版のタブとの同時使用を含む
const fs = require('fs'), path = require('path');
const { FILE, launch, dirUrl, tempDir, oldVersion, eq, ok, main } = require('../lib/support');

main(async () => {
  const dir = tempDir('rows');
  for (const [n, f] of [['new', FILE], ['v121', oldVersion('1.2.1')], ['v110', oldVersion('1.1.0')]]) fs.copyFileSync(f, path.join(dir, n + '.html'));   // 同じ保存先を共有する
  const base = await dirUrl(dir);
  const browser = await launch(); const errors = [], requests = [];
  const run = async (name, fn, o = {}) => {
    const c = await browser.newContext({ viewport: { width: 1000, height: 800 }, ...o }); c.setDefaultTimeout(5000); c.opened = [];
    // リンクの行き先は外に出さず、ここで受ける
    await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { c.opened.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: '<title>stub</title>' }); });
    c.on('page', (p) => { p.on('dialog', (d) => d.accept()); p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); }); });
    try { await fn(c); } catch (e) { ok(`${name}: 途中で止まらない`, false, String(e.message).split('\n')[0]); } await c.close();
  };
  const open = async (c, n = 'new') => { const p = await c.newPage(); p.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('blob:') && !/^https?:\/\/(?!127\.0\.0\.1)/.test(r.url())) requests.push(r.url()); }); await p.goto(`${base}${n}.html`); await p.waitForSelector('#main:not([hidden])'); return p; };
  const shut = async (p) => { const d = p.waitForEvent('close'); await p.close({ runBeforeUnload: true }); await d; };
  const T = (id, o = {}) => ({ id, title: id, due: '', priority: 'mid', memo: '', done: false, createdAt: 1, categories: [], ...o });
  const C = [{ id: 'k1', name: '仕事', color: 'blue' }, { id: 'k2', name: '家', color: 'pink' }];
  const load = async (p, todos, categories = C) => { await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, categories, todos })) }); await p.waitForTimeout(300); };
  const titles = (p) => p.locator('#list .title').allTextContents();
  const row = (p, id) => p.locator(`#list > li[data-id="${id}"]`);
  const cell = (p, key) => p.evaluate((k) => JSON.parse(localStorage.getItem('local-todo:data') ?? '{"cells":{}}').cells[k]?.v ?? null, key);
  const active = (p) => p.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.id ?? '');
  // 見えないときは opacity 0 で押せず、見えるときは opacity 1 で押せる。どちらでも場所は取る
  const visible = (l) => l.evaluate((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); if (r.width <= 4 || r.height <= 4) return 'no-box'; return s.opacity === '1' && s.pointerEvents !== 'none' ? true : s.opacity === '0' && s.pointerEvents === 'none' ? false : `opacity ${s.opacity} / ${s.pointerEvents}`; });
  const ring = (p) => p.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); return [e.matches(':focus-visible'), s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1]; });
  const lum = (v) => { const [r, g, b] = v.match(/[\d.]+/g).map((n) => { n /= 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

  // ---- #30 行のカテゴリで絞り込む ----
  await run('タグで絞り込む', async (c) => {
    let p = await open(c); await load(p, [T('a', { categories: ['k1'] }), T('b', { categories: ['k2'] }), T('ab', { categories: ['k1', 'k2'] }), T('none')]);
    const tag = (n) => p.getByRole('button', { name: `カテゴリ ${n} で絞り込む`, exact: true });
    eq('行のタグはボタンで、名前で絞り込むことが分かり、文字はカテゴリ名', [await tag('仕事').count(), await tag('家').count(), await row(p, 'a').locator('.tag').evaluate((e) => [e.tagName, e.textContent])], [2, 2, ['BUTTON', '仕事']]);
    await row(p, 'a').locator('.tag').click();
    eq('マウスで押すとそのカテゴリだけになり、選択欄と保存値に反映する', [(await titles(p)).sort(), await p.inputValue('#category-filter'), await cell(p, 'settings:category')], [['a', 'ab'], 'id:k1', 'id:k1']);
    await p.reload(); await p.waitForSelector('#main:not([hidden])');
    eq('再読み込みしても保たれる', [(await titles(p)).sort(), await p.inputValue('#category-filter')], [['a', 'ab'], 'id:k1']);
    await p.selectOption('#category-filter', 'all'); eq('解除は選択欄で行う', (await titles(p)).length, 4);
    for (const key of ['Enter', 'Space']) {
      await p.selectOption('#category-filter', 'all'); await row(p, 'b').locator('.tag').focus(); await p.keyboard.press(key);
      eq(`キーボード(${key})でも絞り込める`, [(await titles(p)).sort(), await p.inputValue('#category-filter')], [['ab', 'b'], 'id:k2']);
    }
    await p.selectOption('#category-filter', 'all');
    await p.evaluate(() => { document.querySelector('#categories').open = true; });
    eq('カテゴリの管理の欄のタグはボタンではない', [await p.locator('#category-list .tag').evaluateAll((l) => l.map((e) => e.tagName)), await p.locator('#category-list button.tag').count()], [['SPAN', 'SPAN'], 0]);
    await p.locator('#category-list .tag', { hasText: '仕事' }).click();
    eq('管理の欄のタグを押しても絞り込まない(名前の編集が開く)', [await p.inputValue('#category-filter'), (await titles(p)).length, await p.locator('#category-list form').count()], ['all', 4, 1]);
    await shut(p);
  });
  await run('タグのフォーカス', async (c) => {
    const p = await open(c); await load(p, [T('a', { categories: ['k1'] }), T('b', { categories: ['k2', 'k1'] }), T('c', { categories: ['k2'] })]);
    const where = () => p.evaluate(() => { const e = document.activeElement; return e.matches('#list button.tag') ? [e.closest('li[data-id]').dataset.id, e.textContent] : e.outerHTML.slice(0, 60); });
    const states = () => p.locator('#list .status').evaluateAll((l) => l.map((e) => e.dataset.status));
    for (const key of ['Enter', 'Space']) {
      await p.selectOption('#category-filter', 'all'); await row(p, 'b').locator('.tag', { hasText: '家' }).focus(); await p.keyboard.press(key);
      eq(`キーボード(${key})でタグを押した後も、フォーカスはそのタグに残る`, [await where(), (await titles(p)).sort()], [['b', '家'], ['b', 'c']]);
      for (const k of ['Space', 'Enter', 'Space']) await p.keyboard.press(k);
      eq(`続けて Space や Enter を押しても TODO の状態は変わらず、フォーカスも絞り込みも同じ(${key})`, [await states(), await where(), await p.inputValue('#category-filter')], [['open', 'open'], ['b', '家'], 'id:k2']);
    }
    // 別のタブでカテゴリ名を変え、タグが作り直されても、フォーカスは同じカテゴリのタグに残る
    await p.evaluate(() => { document.activeElement.__old = true; });
    const q = await open(c); await q.evaluate(() => { document.querySelector('#categories').open = true; });
    await q.locator('#category-list > li').filter({ has: q.locator('.tag', { hasText: /^家$/ }) }).locator('.category-view > p').click();
    await q.locator('#category-list form input[type=text]').fill('家族'); await q.keyboard.press('Enter');
    await p.waitForFunction(() => [...document.querySelectorAll('#list button.tag')].some((e) => e.textContent === '家族'));
    eq('別のタブでカテゴリ名が変わってタグが作り直されても、フォーカスは同じカテゴリのタグに残る', [await where(), await p.inputValue('#category-filter'), await p.evaluate(() => document.activeElement.__old ?? false)], [['b', '家族'], 'id:k2', false]);
    await shut(q);
  });
  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) await run(`タグの表示 ${width} ${colorScheme}`, async (c) => {
    const p = await open(c); const long = { id: 'k3', name: 'とても長いカテゴリの名前'.repeat(4), color: 'green' };
    await load(p, [T('a', { categories: ['k1', 'k2', 'k3'] })], [...C, long]);
    const look = await p.locator('#list .tag').evaluateAll((l) => l.map((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return [s.color, s.backgroundColor, r.right, r.height]; }));
    const ratios = look.map(([a, b]) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); });
    ok(`${width}px ${colorScheme} 行のタグは 4.5:1 以上で、24px 以上の高さがあり、横にはみ出さない`, ratios.every((r) => r >= 4.5) && look.every(([, , right, h]) => right <= width && h >= 24) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), JSON.stringify([ratios, look]));
    await p.locator('#list .tag').first().focus(); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab');
    ok(`${width}px ${colorScheme} キーボードで選ぶとフォーカス表示が出る`, await p.evaluate(() => document.activeElement.matches('button.tag') && getComputedStyle(document.activeElement).outlineStyle === 'solid'));
  }, { viewport: { width, height: 800 }, colorScheme });

  // ---- #31 タイトルとカテゴリ名を押して編集する ----
  await run('タイトルで編集', async (c) => {
    const p = await open(c); const link = 'https://example.com/x';
    await load(p, [T('a', { title: 'えらべる題名', createdAt: 3 }), T('b', { title: `リンク ${link} です`, createdAt: 2 }), T('c', { title: '題名c', createdAt: 1 })]);
    const edit = (id) => p.locator(`#list > li[data-id="${id}"] .edit`);
    eq('「編集」ボタンは名前を残したまま見えない', [await p.locator('#list button[aria-label="編集: えらべる題名"]').count(), await visible(p.locator('#list button[aria-label="編集: えらべる題名"]'))], [1, false]);
    eq('見えない「編集」ボタンも読み上げの対象に残る', [await p.getByRole('button', { name: '編集: えらべる題名', exact: true }).count(), await p.getByRole('button', { name: '編集: 題名c', exact: true }).count()], [1, 1]);
    await hiddenSpot(p, row(p, 'a').locator('button.reveal'), '#list', 'TODO の行');
    await row(p, 'a').locator('.title').click();
    eq('タイトルを押すと編集が開き、タイトル欄にフォーカスする', [await edit('a').count(), await p.evaluate(() => document.activeElement.value)], [1, 'えらべる題名']);
    await p.keyboard.press('Escape');
    eq('Esc で閉じると「編集」ボタンにフォーカスが戻り、そのときは見える', [await edit('a').count(), await active(p), await visible(p.locator('#list button[aria-label="編集: えらべる題名"]'))], [0, '編集: えらべる題名', true]);
    await row(p, 'a').locator('.title').click(); await p.locator('.edit textarea').fill('メモ'); await p.locator('.edit button[type=submit]').click();
    eq('保存すると閉じ、「編集」ボタンにフォーカスが戻る', [await edit('a').count(), await active(p), await row(p, 'a').locator('.memo').textContent()], [0, '編集: えらべる題名', 'メモ']);
    const [pop] = await Promise.all([c.waitForEvent('page'), row(p, 'b').locator('.title a').click()]); await pop.waitForLoadState(); await pop.close();
    eq('タイトル内のリンクを押すとリンクを開き、編集は開かない', [c.opened, await edit('b').count()], [[link], 0]);
    await row(p, 'b').locator('.title').click({ position: { x: 3, y: 5 } }); eq('同じタイトルのリンク以外の文字を押すと編集が開く', await edit('b').count(), 1); await p.keyboard.press('Escape');
    const b = await row(p, 'a').locator('.title').boundingBox(); await p.mouse.move(b.x + 1, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 5 }); await p.mouse.up();
    eq('ドラッグで文字を選択したときは開かない', [(await p.evaluate(() => getSelection().toString())).length > 2, await edit('a').count()], [true, 0]);
    await p.evaluate(() => getSelection().removeAllRanges());
    await row(p, 'c').locator('.status').focus(); await p.keyboard.press('Tab');
    eq('状態ボタンの次の Tab で、「分割」ボタンに移る', [await active(p), ...await ring(p)], ['分割: 題名c', true, true]); await p.keyboard.press('Tab');
    eq('さらに Tab で移ると「編集」ボタンが現れ(opacity 1)、:focus-visible の枠が出る', [await active(p), await visible(p.locator('#list button[aria-label="編集: 題名c"]')), ...await ring(p)], ['編集: 題名c', true, true, true]);
    await p.keyboard.press('Enter'); eq('Enter で編集が開く', await edit('c').count(), 1);
    await p.keyboard.press('Escape'); await p.keyboard.press('Tab');
    eq('Tab で離れると「編集」ボタンは再び隠れる', [await active(p), await visible(p.locator('#list button[aria-label="編集: 題名c"]'))], ['削除: 題名c', false]);
  });
  await run('カテゴリ名で編集', async (c) => {
    const p = await open(c); await load(p, [T('a', { categories: ['k1'] })]); await p.evaluate(() => { document.querySelector('#categories').open = true; });
    const li = (n) => p.locator('#category-list > li').filter({ has: p.locator('.tag', { hasText: new RegExp(`^${n}$`) }) });
    eq('カテゴリの「編集」ボタンは名前を残したまま見えない', [await p.locator('button[aria-label="カテゴリを編集: 仕事"]').count(), await visible(p.locator('button[aria-label="カテゴリを編集: 仕事"]'))], [1, false]);
    eq('見えないカテゴリの「編集」ボタンも読み上げの対象に残る', await p.getByRole('button', { name: 'カテゴリを編集: 仕事', exact: true }).count(), 1);
    await hiddenSpot(p, li('仕事').locator('button.reveal'), '#category-list', 'カテゴリの行');
    await li('仕事').locator('.category-view > p').click();
    eq('カテゴリ名を押すと編集が開き、名前の欄にフォーカスする', [await li('仕事').locator('form').count(), await p.evaluate(() => document.activeElement.value)], [1, '仕事']);
    await p.keyboard.press('Escape'); eq('Esc で閉じると「編集」ボタンにフォーカスが戻る', [await p.locator('#category-list form').count(), await active(p)], [0, 'カテゴリを編集: 仕事']);
    // 閉じた直後は「編集」ボタンにフォーカスがあって見えている。そのまま下の行や一覧をマウスで押しても、行がずれて押し損じないこと
    await li('仕事').locator('.category-view > p').click(); await p.keyboard.press('Escape');
    await li('家').locator('button.delete').click(); const gone = await li('家').count(); if (gone === 0) await p.click('#undo-button');
    eq('閉じた直後に別のカテゴリの削除をマウスで押せる', gone, 0);
    await li('仕事').locator('.category-view > p').click(); await p.keyboard.press('Escape'); await row(p, 'a').locator('.title').click();
    eq('閉じた直後に一覧のタイトルを押すと、その TODO の編集が開く', await row(p, 'a').locator('.edit').count(), 1); await p.keyboard.press('Escape');
    const b = await li('家').locator('.tag').boundingBox(); await p.mouse.move(b.x + 1, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + b.width + 30, b.y + b.height / 2, { steps: 5 }); await p.mouse.up();
    eq('カテゴリ名をドラッグで選択したときは開かない', [(await p.evaluate(() => getSelection().toString())).length > 0, await p.locator('#category-list form').count()], [true, 0]);
    await p.evaluate(() => getSelection().removeAllRanges());
    await p.locator('#category-name').focus(); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    const first = await active(p); const shown = await visible(p.locator(':focus')), rung = await ring(p);
    await p.keyboard.press('Enter');
    eq('Tab で「編集」ボタンが現れ(opacity 1)、:focus-visible の枠が出て、Enter で開く', [first, shown, ...rung, await li('仕事').locator('form').count()], ['カテゴリを編集: 仕事', true, true, true, 1]);
  });

  // フォーカスで現れた「編集」ボタンは、押せる要素と重ならず、行の高さと位置も変えない
  for (const width of [360, 1000]) await run(`現れた「編集」ボタンの重なり ${width}`, async (c) => {
    const p = await open(c); const long = { id: 'k3', name: '長いカテゴリ名'.repeat(3), color: 'green' };
    await load(p, [
      T('one', { title: '一行', categories: ['k1'], createdAt: 4 }),
      T('one2', { title: '一行', categories: ['k1', 'k2', 'k3'], due: '2027-01-01', priority: 'high', createdAt: 3 }),
      T('long', { title: '長いタイトル'.repeat(12), categories: ['k1', 'k2'], memo: 'メモ', createdAt: 2 }),
      T('link', { title: `リンク https://example.com/${'p'.repeat(60)} と長い文 ${'あ'.repeat(40)}`, categories: ['k2', 'k3'], createdAt: 1 }),
    ], [...C, long]);
    await p.selectOption('#sort', 'created');
    await p.evaluate(() => { document.querySelector('#categories').open = true; });
    const probe = (sel) => p.evaluate((s) => {
      const b = document.activeElement, r = b.getBoundingClientRect(), e2 = (q) => [q.left, q.top, q.right, q.bottom].map(Math.round);
      const hit = [...document.querySelectorAll(s)].filter((e) => e !== b && e.getClientRects().length).flatMap((e) => [...e.getClientRects()].map((q) => [e.className || e.tagName, q]))
        .filter(([, q]) => q.width && q.height && q.left < r.right && r.left < q.right && q.top < r.bottom && r.top < q.bottom).map(([n, q]) => [n, e2(q)]);
      return { name: b.getAttribute('aria-label'), at: e2(r), shown: r.width > 4 && r.height > 4 && getComputedStyle(b).opacity === '1', inside: r.left >= 0 && r.right <= innerWidth, hit };
    }, sel);
    const layout = () => p.evaluate(() => [...document.querySelectorAll('#list > li, #category-list > li')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top + scrollY), Math.round(r.height)]; }));
    const clickables = '#list button, #list a, #list input, #category-list button, #category-list a';
    for (const id of ['one', 'one2', 'long', 'link']) {
      const before = await layout(); await row(p, id).locator('button.reveal').focus();
      const r = await probe(clickables);
      eq(`${width}px ${id}: フォーカスで現れた「編集」ボタンは、状態・削除・タグ・リンクと重ならず、画面に収まる`, [r.name?.startsWith('編集: '), r.shown, r.inside, r.hit.length ? [r.at, r.hit] : []], [true, true, true, []]);
      eq(`${width}px ${id}: 現れても行の高さと位置は変わらない`, await layout(), before);
    }
    for (const n of ['仕事', long.name]) {
      const li = p.locator('#category-list > li').filter({ has: p.locator('.tag', { hasText: n }) });
      const before = await layout(); await li.locator('button.reveal').focus();
      const r = await probe(clickables);
      eq(`${width}px カテゴリ ${n.slice(0, 7)}: 現れた「編集」ボタンは削除ボタンと重ならず、画面に収まる`, [r.name, r.shown, r.inside, r.hit], [`カテゴリを編集: ${n}`, true, true, []]);
      eq(`${width}px カテゴリ ${n.slice(0, 7)}: 現れても行の高さと位置は変わらない`, await layout(), before);
    }
    await p.locator('#search').focus();
  }, { viewport: { width, height: 1200 } });

  // ---- #32 長い URL ----
  await run('長い URL', async (c) => {
    const p = await open(c);
    const x40 = 'https://example.com/' + 'a'.repeat(20), x41 = x40 + 'b', host = 'https://' + 'sub.'.repeat(9) + 'example.com';   // 40文字、41文字、47文字のホスト
    const cases = [
      ['短い', 'https://a.co/x', 'https://a.co/x'],
      ['ちょうど40文字', x40, x40],
      ['41文字', x41, x40.slice(0, 39) + '…'],
      ['長いパスと検索', 'https://example.com/very/long/path/to/a/page?query=value#frag', 'https://example.com/very/long/path/to/a…'],
      ['http と大文字', 'HTTP://EXAMPLE.COM/' + 'X'.repeat(40), 'HTTP://EXAMPLE.COM/' + 'X'.repeat(20) + '…'],
      ['ホストが40文字を超える', host + '/path', host + '…'],
      ['ホストだけで40文字を超える', host, host],
      ['ポートと IPv6', 'http://[2001:db8::1]:8080/' + 'p'.repeat(30), 'http://[2001:db8::1]:8080/' + 'p'.repeat(13) + '…'],
    ];
    await load(p, cases.map(([, u], i) => T('u' + i, { title: `題 ${u} 末`, memo: `メモ ${u}`, createdAt: 100 - i })), []);
    for (const [[name, url, shown], i] of cases.map((x, k) => [x, k])) {
      const got = await row(p, 'u' + i).locator('a').evaluateAll((l) => l.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('title'), a.target, a.rel]));
      const want = [shown, new URL(url).href, shown === url ? null : url, '_blank', 'noopener noreferrer'];   // href は正規化した元の URL
      eq(`${name}: タイトルとメモで、表示だけを短くし、href と title は元の URL`, got, [want, want]);
    }
    const ls = JSON.parse(await p.evaluate(() => localStorage.getItem('local-todo:data')));
    eq('保存内容は元の URL のまま', ls.todos.find((t) => t.id === 'u3').title, `題 ${cases[3][1]} 末`);
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#export')]); const j = JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
    eq('JSON は元の URL のまま', [j.todos.find((t) => t.id === 'u3').title, j.todos.find((t) => t.id === 'u3').memo], [`題 ${cases[3][1]} 末`, `メモ ${cases[3][1]}`]);
    await p.fill('#search', 'query=value#frag'); eq('検索は隠れた部分でも一致する', await p.locator('#list > li').evaluateAll((l) => l.map((e) => e.dataset.id)), ['u3']); await p.fill('#search', '');
    await openEditOf(p, 'u3'); eq('編集欄は元の文字のまま', [await p.inputValue('.edit input[type=text]'), await p.inputValue('.edit textarea')], [`題 ${cases[3][1]} 末`, `メモ ${cases[3][1]}`]); await p.keyboard.press('Escape');
    const [pop] = await Promise.all([c.waitForEvent('page'), row(p, 'u3').locator('.title a').click()]); await pop.waitForLoadState();
    eq('押すと元の URL を開く(# 以降は送らない)', [pop.url(), c.opened.at(-1)], [cases[3][1], cases[3][1].split('#')[0]]); await pop.close();
    // リンクにしない規則は保つ。長くても、元の文字をそのまま表示する
    const bad = ['https://user@evil.example/' + 'a'.repeat(40), 'https://google.com%40x@evil.example/' + 'a'.repeat(40), 'https://exa%00mple.com/' + 'a'.repeat(40), 'javascript:alert(1)//' + 'a'.repeat(40)];
    await load(p, bad.map((u, i) => T('n' + i, { title: u, memo: u })), []);
    eq('リンクにしない URL は、長くても元の文字のまま表示する', await Promise.all(bad.map(async (u, i) => [await row(p, 'n' + i).locator('a').count(), await row(p, 'n' + i).locator('.title').textContent(), await row(p, 'n' + i).locator('.memo').textContent()])), bad.map((u) => [0, u, u]));
    const marks = ['202E', '2067']; const tail = 'https://example.com/' + 'moc.elgoog//:sptth/'.repeat(3);
    await load(p, marks.map((m) => T(m, { title: `x${String.fromCharCode(parseInt(m, 16))}${tail} y` })), []);
    for (const m of marks) {
      const r = await row(p, m).locator('a').evaluateAll((x) => x.map((a) => { const n = a.firstChild; const at = [...n.data].map((_, i) => { const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 1); return g.getBoundingClientRect().left; }); return [n.data, a.getAttribute('href'), at.every((v, i) => !i || v > at[i - 1])]; }));
      eq(`U+${m} が前にあっても、短くした URL は本来の順に左から並ぶ`, r, [[tail.slice(0, 39) + '…', tail, true]]);
    }
  });
  for (const colorScheme of ['light', 'dark']) await run(`長い URL 360px ${colorScheme}`, async (c) => {
    const p = await open(c); const u = 'https://example.com/' + 'long/'.repeat(60), h = 'https://' + 'very-long-host-name.'.repeat(6) + 'example/' + 'x'.repeat(50);
    await load(p, [T('a', { title: `x ${u}`, memo: u }), T('b', { title: h, memo: `${h} ${u}`, done: true })], []);
    const r = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth, right: Math.max(...[...document.querySelectorAll('.item a')].flatMap((a) => [...a.getClientRects()].map((q) => q.right))), shown: [...document.querySelectorAll('.item a')].map((a) => a.textContent.length) }));
    ok(`360px ${colorScheme}: 短くした URL もホストの長い URL も横にはみ出さない`, r.wide <= 360 && r.right <= 360 && r.shown.length === 5, JSON.stringify(r));
  }, { viewport: { width: 360, height: 700 }, colorScheme });

  // ---- #33 並び順の初期値 ----
  const three = [T('x', { due: '2027-03-01', createdAt: 3 }), T('y', { due: '2027-01-01', createdAt: 1 }), T('z', { createdAt: 2 })];   // 期限順は y x z、追加順(新しい順)は x z y
  await run('並び順の初期値', async (c) => {
    let p = await open(c);
    eq('保存がなければ期限順(選択欄も期限順)', [await p.inputValue('#sort'), await p.locator('#sort option:checked').textContent()], ['due', await p.locator('#sort option[value=due]').textContent()]);
    await load(p, three); eq('期限順で表示する', await titles(p), ['y', 'x', 'z']);
    await p.waitForTimeout(300); eq('使い始めただけでは並び順を保存しない', await cell(p, 'settings:sort'), null);
    await p.selectOption('#sort', 'created'); await p.waitForTimeout(300); await shut(p); p = await open(c);
    eq('保存した追加順は開き直しても保たれる', [await p.inputValue('#sort'), await titles(p), await cell(p, 'settings:sort')], ['created', ['x', 'z', 'y'], 'created']);
    await p.locator('input[name=filter][value=open]').check({ force: true }); await p.waitForTimeout(300); await shut(p); p = await open(c);
    eq('ほかの設定を変えても、保存した並び順は変わらない', [await p.inputValue('#sort'), await cell(p, 'settings:sort')], ['created', 'created']);
  });
  await run('未知の並び順', async (c) => {
    let p = await open(c); await load(p, three); await p.selectOption('#sort', 'priority'); await p.waitForTimeout(400);
    // 保存データの並び順だけを、未知の値に書き換える(両方の保存先)
    await p.evaluate(async () => {
      const k = 'local-todo:data', d = JSON.parse(localStorage.getItem(k)); d.clock += 1; d.cells['settings:sort'] = { v: 'bogus', s: [d.clock, 'zzzzzzzz'] }; const text = JSON.stringify(d); localStorage.setItem(k, text);
      await new Promise((done, fail) => { const q = indexedDB.open('local-todo', 1); q.onerror = fail; q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(text, 'doc'); t.oncomplete = () => { q.result.close(); done(); }; }; });
    });
    await shut(p); p = await open(c);
    eq('未知の値は無視して期限順で表示する', [await cell(p, 'settings:sort'), await p.inputValue('#sort'), await titles(p)], ['bogus', 'due', ['y', 'x', 'z']]);
  });
  for (const [name, n] of [['1.2.1', 'v121'], ['1.1.0', 'v110']]) {
    await run(`${name} で保存した並び順`, async (c) => {
      let p = await open(c, n); await load(p, three); await p.locator('input[name=filter][value=all]').check({ force: true }); await p.locator('input[name=filter][value=open]').check({ force: true }); await p.waitForTimeout(500);
      const kept = await cell(p, 'settings:sort'); await shut(p);
      p = await open(c); await p.waitForTimeout(400);
      eq(`${name} が絞り込みと一緒に保存した追加順は、更新しても保たれる`, [kept, await p.inputValue('#sort'), await titles(p), await cell(p, 'settings:sort')], ['created', 'created', ['x', 'z', 'y'], 'created']);
    });
    await run(`${name} で設定を保存していない`, async (c) => {
      let p = await open(c, n); await load(p, three); await p.waitForTimeout(500); const kept = await cell(p, 'settings:sort'); await shut(p);
      p = await open(c); await p.waitForTimeout(400);
      eq(`${name} で並び順を保存していなければ、更新後は期限順`, [kept, await p.inputValue('#sort'), await titles(p), await cell(p, 'settings:sort')], [null, 'due', ['y', 'x', 'z'], null]);
    });
    await run(`${name} のタブと同時使用`, async (c) => {
      const a = await open(c); await load(a, three); const o = await open(c, n); await o.waitForTimeout(400);
      const oldSort = await o.inputValue('#sort'); await a.waitForTimeout(400); const before = await cell(a, 'settings:sort');
      await o.selectOption('#sort', 'priority'); await o.waitForTimeout(600);
      await a.reload(); await a.waitForSelector('#main:not([hidden])'); await a.waitForTimeout(300);
      eq(`${name} のタブと同時に開いても、新版は並び順を書き換えず、${name} で選んだ値が残る`, [oldSort, before, await a.inputValue('#sort'), await cell(a, 'settings:sort')], ['created', null, 'priority', 'priority']);
      await a.selectOption('#sort', 'due'); await a.waitForTimeout(600); await o.reload(); await o.waitForSelector('#main:not([hidden])');
      eq(`新版で選んだ期限順は ${name} のタブにも伝わる`, await o.inputValue('#sort'), 'due');
    });
  }

  ok('コンソールとページのエラーなし', errors.length === 0, errors.join(' | '));
  ok('外部通信なし(リンクの行き先は、ここで受けたものだけ)', requests.length === 0, requests.join(' | '));

  // 見えないボタンの場所をマウスで押しても、何も起きない(編集が開かず、フォーカスも移らず、一覧と保存内容も変わらない)
  async function hiddenSpot(p, button, list, where) {
    const snap = () => p.evaluate((l) => [document.querySelector(l).innerHTML, localStorage.getItem('local-todo:data'), document.querySelectorAll('form.edit, #category-list form, dialog[open]').length], list);
    await p.locator('#search').focus(); const before = await snap(); const b = await button.boundingBox();
    const under = await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button, a, input, select, textarea')?.outerHTML.slice(0, 60) ?? null, [b.x + b.width / 2, b.y + b.height / 2]);
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(300);
    eq(`${where}: 見えない「編集」ボタンの場所を押しても何も起きない`, [await visible(button), under, await p.evaluate(() => document.activeElement.closest('#list, #category-list') ? document.activeElement.outerHTML.slice(0, 60) : 'outside'), await snap()], [false, null, 'outside', before]);
  }
  async function openEditOf(p, id) { await row(p, id).locator('.title').click({ position: { x: 3, y: 5 } }); }
});
