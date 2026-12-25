// n キーのショートカットと、「削除」ボタンの大きさ
const { launch, appUrl, shot, ok, main } = require('../lib/support');

main(async () => {
  const APP = await appUrl();
  const browser = await launch();
  const errors = [];
  const open = async (o = {}, init) => {
    const c = await browser.newContext({ viewport: { width: 1000, height: 700 }, ...o }); c.setDefaultTimeout(5000);
    const p = await c.newPage(); if (init) await p.addInitScript(init);
    p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); }); p.on('dialog', (d) => d.accept());
    await p.goto(APP); if (!init) await p.waitForSelector('#main:not([hidden])'); return p;
  };
  const cats = [{ id: 'c1', name: '仕事', color: 'blue' }, { id: 'c2', name: '長い名前のカテゴリ'.repeat(4), color: 'pink' }];
  const load = async (p, n = 40) => {
    const todos = Array.from({ length: n }, (_, i) => ({ id: `t${i}`, title: i === 2 ? 'TODO2 https://example.com/a' : i === 1 ? '長い題名'.repeat(20) : `TODO${i}`, due: i % 2 ? '2027-01-02' : '', priority: 'mid', memo: i === 0 ? 'メモ' : '', done: i === 3, createdAt: 1000 - i, categories: i === 0 ? ['c1', 'c2'] : [] }));
    await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, categories: cats, todos })) });
    await p.waitForSelector('.item'); await p.waitForTimeout(100);
  };
  const focused = (p) => p.evaluate(() => document.activeElement.id === 'add-title');
  const blur = (p) => p.evaluate(() => document.activeElement.blur());
  const bottom = (p) => p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  // タイトル欄が画面内にあり、下の通知にも隠れていないこと
  const seen = (p) => p.evaluate(() => {
    const t = document.querySelector('#add-title'), r = t.getBoundingClientRect(), label = t.closest('.field').getBoundingClientRect(), dock = document.querySelector('#dock').getBoundingClientRect();
    const limit = dock.height > 12 ? dock.top : innerHeight;
    return { ok: label.top >= 0 && r.bottom <= limit && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === t, top: label.top, bottom: r.bottom, limit };
  });
  const send = (p, init, sel) => p.evaluate(([o, s]) => { const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...o }); (s ? document.querySelector(s) : document.body).dispatchEvent(e); return [document.activeElement.id === 'add-title', e.defaultPrevented]; }, [init, sel]);

  // ---- 動く場合 ----
  for (const [w, h] of [[1000, 700], [360, 640], [360, 300]]) {
    const p = await open({ viewport: { width: w, height: h } }); await load(p);
    for (const key of ['n', 'Shift+N', 'N']) {
      await blur(p); await bottom(p); const y = await p.evaluate(() => scrollY); await p.keyboard.press(key); const s = await seen(p);
      ok(`${w}x${h} ${key}: 一番下からタイトル欄へ移り、n は入力されない`, y > 500 && await focused(p) && s.ok && await p.inputValue('#add-title') === '', s);
    }
    await blur(p); await p.click('[aria-label="削除: TODO5"]');
    await p.setInputFiles('#import-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from('{') }); await p.waitForFunction(() => document.querySelector('#notices').textContent); await p.waitForTimeout(100);
    await bottom(p); await p.focus('#undo-button'); await p.keyboard.press('n'); const s = await seen(p);
    ok(`${w}x${h} 通知と「元に戻す」の表示中でも隠れない`, await focused(p) && s.ok && await p.isVisible('#undo'), s);
    await p.context().close();
  }
  let p = await open(); await load(p);
  const y0 = await p.evaluate(() => { scrollTo(0, 0); document.activeElement.blur(); return scrollY; }); await p.keyboard.press('n');
  ok('すでに見えていればスクロールしない', y0 === 0 && await p.evaluate(() => scrollY) === 0 && await focused(p));
  await p.keyboard.type('nN'); ok('移った後の n はふつうに入力できる', await p.inputValue('#add-title') === 'nN');
  for (const [name, sel] of [['ボタン', '[aria-label="編集: TODO6"]'], ['状態のボタン', '.item .status'], ['チェックボックス', '#add-categories input[type=checkbox]'], ['リンク', '.item .title a'], ['ラジオボタン', 'input[name=filter][value=all]'], ['見出し(summary)', '#categories-summary']]) {
    await p.focus(sel); await p.keyboard.press('n'); ok(`${name}にフォーカスがあるとき動く`, await focused(p));
  }

  // ---- 内容を変えない ----
  await p.fill('#add-title', '途中'); await p.fill('#add-due', '2027-05-06'); await p.selectOption('#add-priority', 'high'); await p.fill('#search', 'TODO'); await p.selectOption('#sort', 'due');
  await p.locator('input[name=filter][value=open]').check({ force: true }); await p.click('[aria-label="編集: TODO6"]'); await p.fill('.edit textarea', '編集中');
  const state = () => p.evaluate(() => JSON.stringify([...document.querySelectorAll('input, select, textarea')].map((x) => [x.value, x.checked])));
  const before = await state(); await p.focus('[aria-label="編集: TODO8"]'); await p.keyboard.press('n');
  ok('入力途中の内容、編集中のフォーム、絞り込みを変えない', await focused(p) && await state() === before && await p.inputValue('.edit textarea') === '編集中');

  // ---- 動かない場合 ----
  await p.evaluate(() => { document.querySelector('#categories').open = true; const d = document.createElement('div'); d.contentEditable = 'true'; d.id = 'ce'; d.innerHTML = '<b id="in-ce">x</b>'; document.querySelector('.page').append(d); });
  for (const sel of ['#search', '#category-name', '#add-due', '.edit input[type=text]', '.edit input[type=date]', '.edit textarea', '#ce', '#sort', '#category-filter', '#add-priority']) {
    await p.focus(sel); await p.keyboard.press('n'); ok(`${sel} では動かない`, !await focused(p));
  }
  ok('検索欄と textarea には n が入る', await p.inputValue('#search') === 'TODOn' && /n/.test(await p.inputValue('.edit textarea')));
  await p.fill('#search', '');
  for (const mod of ['Control', 'Alt', 'Meta']) { await blur(p); const got = await send(p, { key: 'n', code: 'KeyN', [{ Control: 'ctrlKey', Alt: 'altKey', Meta: 'metaKey' }[mod]]: true }); ok(`${mod}+n では動かず、既定の動作も止めない`, got.join() === 'false,false', got); }
  for (const [name, init, want] of [
    ['押しっぱなし', { key: 'n', code: 'KeyN', repeat: true }, false], ['変換中', { key: 'n', code: 'KeyN', isComposing: true }, false], ['変換中の Process', { key: 'Process', code: 'KeyN', isComposing: true }, false],
    ['日本語入力オン(Process)', { key: 'Process', code: 'KeyN', keyCode: 229 }, true], ['key が Unidentified', { key: 'Unidentified', code: 'KeyN' }, true], ['かな入力の「み」', { key: 'み', code: 'KeyN' }, true], ['全角の n', { key: 'n', code: 'KeyN' }, true],
    ['日本語入力オンの別のキー', { key: 'Process', code: 'KeyM' }, false],
    ['Dvorak の n(位置は KeyL)', { key: 'n', code: 'KeyL' }, true], ['Dvorak の b(位置は KeyN)', { key: 'b', code: 'KeyN' }, false], ['ロシア語配列の т', { key: 'т', code: 'KeyN' }, false], ['Dead キー', { key: 'Dead', code: 'KeyN' }, false],
    ['AltGraph', { key: 'n', code: 'KeyN', modifierAltGraph: true }, false], ['別の文字', { key: 'm', code: 'KeyM' }, false],
  ]) { await blur(p); const got = await send(p, init); ok(`${name}: ${want ? '動く' : '動かない'}`, got[0] === want && got[1] === want, got); }
  await blur(p); const count = errors.length; const bare = await p.evaluate(() => { document.body.dispatchEvent(new Event('keydown', { bubbles: true })); document.querySelector('.item .status').dispatchEvent(new Event('keydown', { bubbles: true })); return document.activeElement.id; });
  await p.waitForTimeout(50); ok('key も code もない keydown では例外が出ず、動かない', bare === '' && errors.length === count, [bare, errors.splice(count)]);
  await blur(p); await p.evaluate(() => document.dispatchEvent(new CompositionEvent('compositionstart'))); const mid = await send(p, { key: 'n', code: 'KeyN' });
  await p.evaluate(() => document.dispatchEvent(new CompositionEvent('compositionend'))); ok('変換の開始から確定までは動かない', !mid[0], mid);
  await p.context().close();

  p = await open({}, () => { IDBFactory.prototype.open = () => ({}); }); // 保存先の応答を待っている間
  await p.waitForSelector('#loading:not([hidden])'); const early = await send(p, { key: 'n', code: 'KeyN' }); const hiddenYet = await p.locator('#main').isHidden();
  ok('読み込みが終わる前は動かない', hiddenYet && early.join() === 'false,false', [hiddenYet, early]); await p.context().close();

  // ---- 案内 ----
  p = await open({ viewport: { width: 360, height: 640 } });
  ok('案内と aria-keyshortcuts があり、欄の名前には案内を含めない', await p.isVisible('.shortcut') && await p.getAttribute('#add-title', 'aria-keyshortcuts') === 'n' && await p.getByRole('textbox', { name: 'タイトル(必須)', exact: true }).count() === 1);
  ok('360px: 案内は1行に収まり、横にはみ出さない', await p.evaluate(() => { const s = document.querySelector('.shortcut'), l = s.parentElement; return l.getBoundingClientRect().height < 30 && s.getBoundingClientRect().right <= l.getBoundingClientRect().right && document.documentElement.scrollWidth <= 360; }));
  await p.context().close();
  p = await open({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true }); ok('タッチ操作だけの端末では案内を隠す', !await p.isVisible('.shortcut'), await p.evaluate(() => ['any-hover: hover', 'any-pointer: fine'].map((q) => matchMedia(`(${q})`).matches))); await p.context().close();

  // ---- 削除ボタン ----
  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) {
    const tag = `${width}px ${colorScheme}`; p = await open({ viewport: { width, height: 740 }, colorScheme }); await load(p, 6); await p.evaluate(() => { document.querySelector('#categories').open = true; });
    const rows = await p.evaluate(() => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return [...document.querySelectorAll('button.delete')].map((d) => {
        const e = d.previousElementSibling, a = d.getBoundingClientRect(), b = e.getBoundingClientRect(), s = getComputedStyle(d), [x, y] = [s.color, s.backgroundColor].map(lum).sort((m, n) => n - m);
        const box = d.closest('.item, .category-list > li').getBoundingClientRect();
        return { text: d.textContent, w: a.width, h: a.height, ew: b.width, eh: b.height, font: parseFloat(s.fontSize), gap: a.left - b.right, mid: Math.abs(a.top + a.height / 2 - b.top - b.height / 2), contrast: (x + 0.05) / (y + 0.05), inside: a.right <= box.right && a.bottom <= box.bottom };
      });
    });
    ok(`${tag} 「削除」は編集より小さく、24px 以上で、間隔があり、縦位置がそろう(${rows.length}個)`, rows.length === 8 && rows.every((r) => r.text === '削除' && r.w >= 24 && r.h >= 24 && r.w * r.h < r.ew * r.eh * 0.6 && r.font < 14 && r.eh === 44 && r.gap >= 12 && r.mid <= 1 && r.contrast >= 4.5 && r.inside), rows);
    console.log('INFO', tag, JSON.stringify(rows[0]));
    ok(`${tag} 横にはみ出さない`, await p.evaluate(() => document.documentElement.scrollWidth) <= width);
    await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: shot(`delete-button-${width}-${colorScheme}.png`), fullPage: true });
    await p.focus('[aria-label="編集: TODO0"]'); await p.keyboard.press('Tab');
    const ring = await p.evaluate(() => [document.activeElement.getAttribute('aria-label'), getComputedStyle(document.activeElement).outlineWidth, getComputedStyle(document.activeElement).outlineStyle].join());
    await p.keyboard.press('Enter'); ok(`${tag} Tab で移るとフォーカス表示が出て、Enter で削除できる`, ring === '削除: TODO0,3px,solid' && await p.locator('.item').count() === 5, ring);
    await p.click('[aria-label^="削除: TODO2"]'); const two = await p.locator('.item').count(); await p.click('#undo-button');
    ok(`${tag} クリックで削除でき、元に戻せる`, two === 4 && await p.locator('.item').count() === 5);
    await p.click('[aria-label="カテゴリを削除: 仕事"]'); const one = await p.locator('.category-list > li').count(); await p.locator('.category-list .delete').focus(); await p.keyboard.press('Space');
    ok(`${tag} カテゴリもクリックとキーボードで削除できる`, one === 1 && await p.locator('.category-list > li').count() === 0);
    await p.context().close();
  }

  ok('コンソールとページのエラーなし', errors.length === 0, errors.join(' | '));
});
