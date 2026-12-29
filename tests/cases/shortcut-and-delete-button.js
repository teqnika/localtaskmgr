// n キーのショートカット(1.3.0 から、追加の入力画面を開く)と、「削除」ボタンの大きさ
const { launch, appUrl, shot, ok, main, openAdd, closeAdd, inAdd, openEdit } = require('../lib/support');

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
  // 入力画面が開いていて、タイトル欄にフォーカスがある
  const focused = (p) => p.evaluate(() => document.querySelector('#add-dialog').open && document.activeElement.id === 'add-title');
  const blur = async (p) => { await closeAdd(p); await p.evaluate(() => document.activeElement.blur()); };
  const bottom = (p) => p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  // タイトル欄が画面内にあり、通知などに隠れていないこと
  const seen = (p) => p.evaluate(() => {
    const t = document.querySelector('#add-title'), r = t.getBoundingClientRect(), label = t.closest('.field').getBoundingClientRect();
    return { ok: label.top >= 0 && r.bottom <= innerHeight && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === t, top: label.top, bottom: r.bottom, limit: innerHeight };
  });
  const send = (p, init, sel) => p.evaluate(([o, s]) => { const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...o }); (s ? document.querySelector(s) : document.body).dispatchEvent(e); return [document.activeElement.id === 'add-title', e.defaultPrevented]; }, [init, sel]);

  // ---- 動く場合 ----
  for (const [w, h] of [[1000, 700], [360, 640], [360, 300]]) {
    const p = await open({ viewport: { width: w, height: h } }); await load(p);
    for (const key of ['n', 'Shift+N', 'N']) {
      await blur(p); await bottom(p); const y = await p.evaluate(() => scrollY); await p.keyboard.press(key); const s = await seen(p);
      ok(`${w}x${h} ${key}: 一番下から入力画面を開いてタイトル欄へ移り、n は入力されず、ページはスクロールしない`, y > 500 && await focused(p) && s.ok && await p.inputValue('#add-title') === '' && await p.evaluate(() => scrollY) === y, s);
    }
    await blur(p); await p.click('[aria-label="削除: TODO5"]');
    await p.setInputFiles('#import-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from('{') }); await p.waitForFunction(() => document.querySelector('#notices').textContent); await p.waitForTimeout(100);
    await bottom(p); await p.focus('#undo-button'); await p.keyboard.press('n'); const s = await seen(p);
    ok(`${w}x${h} 通知と「元に戻す」の表示中でも隠れない`, await focused(p) && s.ok && await p.isVisible('#undo'), s);
    await p.keyboard.press('Escape'); ok(`${w}x${h} Esc で閉じると、開く前の「元に戻す」にフォーカスが戻る`, await p.evaluate(() => !document.querySelector('#add-dialog').open && document.activeElement.id === 'undo-button'));
    await p.context().close();
  }
  let p = await open(); await load(p);
  const y0 = await p.evaluate(() => { scrollTo(0, 0); document.activeElement.blur(); return scrollY; }); await p.keyboard.press('n');
  ok('一番上でもスクロールしない', y0 === 0 && await p.evaluate(() => scrollY) === 0 && await focused(p));
  await p.keyboard.type('nN'); ok('開いている間の n はふつうに入力できる', await p.inputValue('#add-title') === 'nN' && await p.locator('#add-dialog[open]').count() === 1);
  await p.fill('#add-title', '');
  for (const [name, sel] of [['ボタン', '[aria-label="編集: TODO6"]'], ['状態のボタン', '.item .status'], ['「TODO を追加」ボタン', '#add-open'], ['リンク', '.item .title a'], ['ラジオボタン', 'input[name=filter][value=all]'], ['絞り込みのチェックボックス', '#category-filter input'], ['見出し(summary)', '#categories-summary']]) {
    await closeAdd(p); await p.focus(sel); await p.keyboard.press('n'); ok(`${name}にフォーカスがあるとき動く`, await focused(p) && await p.inputValue('#add-title') === '');
  }
  await closeAdd(p);

  // ---- 内容を変えない ----
  await inAdd(p, async () => { await p.fill('#add-title', '途中'); await p.fill('#add-due', '2027-05-06'); await p.selectOption('#add-priority', 'high'); }); await p.fill('#search', 'TODO'); await p.selectOption('#sort', 'due');
  await p.locator('input[name=filter][value=open]').check({ force: true }); await openEdit(p.locator('[aria-label="編集: TODO6"]')); await p.fill('.edit textarea', '編集中');
  const state = () => p.evaluate(() => JSON.stringify([...document.querySelectorAll('input, select, textarea')].map((x) => [x.value, x.checked])));
  const before = await state(); await p.focus('[aria-label="編集: TODO8"]'); await p.keyboard.press('n');
  ok('入力途中の内容、編集中のフォーム、絞り込みを変えない', await focused(p) && await state() === before && await p.inputValue('.edit textarea') === '編集中');
  await closeAdd(p);

  // ---- 動かない場合 ----
  await p.evaluate(() => { document.querySelector('#categories').open = true; const d = document.createElement('div'); d.contentEditable = 'true'; d.id = 'ce'; d.innerHTML = '<b id="in-ce">x</b>'; document.querySelector('.page').append(d); });
  // #add- で始まるものは、開いた入力画面の中の欄。開いている間は n で動かない
  for (const sel of ['#search', '#category-name', '#add-due', '.edit input[type=text]', '.edit input[type=date]', '.edit textarea', '#ce', '#sort', '#add-priority', '#add-categories input[type=checkbox]']) {
    if (sel.startsWith('#add-')) await openAdd(p); else await closeAdd(p);
    await p.focus(sel); await p.keyboard.press('n'); ok(`${sel} では動かない`, !await focused(p) && await p.locator(sel).first().evaluate((e) => e === document.activeElement));
  }
  await closeAdd(p);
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
  ok('案内と aria-keyshortcuts は「TODO を追加」ボタンにあり、ボタンの名前には案内を含めない', await p.isVisible('#add-open .shortcut') && await p.locator('.shortcut').count() === 1 && await p.getAttribute('#add-open', 'aria-keyshortcuts') === 'n' && await p.getByRole('button', { name: 'TODO を追加', exact: true }).count() === 1);
  await openAdd(p); ok('タイトル欄の名前は「タイトル(必須)」', await p.getByRole('textbox', { name: 'タイトル(必須)', exact: true }).count() === 1); await closeAdd(p);
  ok('360px: 案内はボタンの文字と同じ行に収まり、横にはみ出さない', await p.evaluate(() => {
    const s = document.querySelector('#add-open .shortcut'), b = s.parentElement, r = document.createRange(); r.selectNodeContents(b.firstChild);
    const t = r.getClientRects(), a = s.getBoundingClientRect(), mid = (x) => x.top + x.height / 2;
    return t.length === 1 && Math.abs(mid(t[0]) - mid(a)) < 6 && a.right <= b.getBoundingClientRect().right && document.documentElement.scrollWidth <= 360;
  }));
  await p.context().close();
  p = await open({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true }); ok('タッチ操作だけの端末では案内を隠す', !await p.isVisible('.shortcut'), await p.evaluate(() => ['any-hover: hover', 'any-pointer: fine'].map((q) => matchMedia(`(${q})`).matches))); await p.context().close();

  // ---- 削除ボタン ----
  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) {
    const tag = `${width}px ${colorScheme}`; p = await open({ viewport: { width, height: 740 }, colorScheme }); await load(p, 6); await p.evaluate(() => { document.querySelector('#categories').open = true; });
    const rows = await p.evaluate(() => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      // 1.3.0 から、削除はゴミ箱のアイコン(SVG)。編集ボタンは Tab のときだけ見えるが、見えないときも同じ場所にあるため、それも含めて間隔を見る
      const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
      const bgOf = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(.*, 0\)$/.test(c) && c !== 'transparent') return c; } return 'rgb(255, 255, 255)'; };
      return [...document.querySelectorAll('button.delete')].map((d) => {
        const a = d.getBoundingClientRect(), s = getComputedStyle(d), svg = d.querySelectorAll('svg'), icon = svg[0]?.getBoundingClientRect();
        const box = d.closest('.item, .category-list > li'), near = [...box.querySelectorAll('button, a, .title, .category-view > p')].filter((e) => e !== d && shown(e)).map((e) => e.getBoundingClientRect())
          .filter((r) => r.top < a.bottom && a.top < r.bottom && r.left < a.left).map((r) => a.left - r.right);
        const e = d.previousElementSibling, b = e.getBoundingClientRect();   // 隠れた「編集」ボタン。見えなくても場所と大きさは残る
        const [x, y] = [s.color, s.backgroundColor].map(lum).sort((m, n) => n - m), [u, v] = [s.color, bgOf(box)].map(lum).sort((m, n) => n - m);
        return { text: d.textContent.trim(), svg: svg.length, hidden: svg[0]?.getAttribute('aria-hidden'), stroke: svg[0] && getComputedStyle(svg[0]).stroke, color: s.color, name: d.getAttribute('aria-label'), title: d.title, w: a.width, h: a.height, iw: icon?.width ?? 0, edit: e.matches('button.reveal'), ew: b.width, eh: b.height, editGap: a.left - b.right, mid: Math.abs(a.top + a.height / 2 - b.top - b.height / 2),
          gap: Math.min(Infinity, ...near), contrast: (x + 0.05) / (y + 0.05), onRow: (u + 0.05) / (v + 0.05), inside: a.right <= box.getBoundingClientRect().right && a.bottom <= box.getBoundingClientRect().bottom };
      });
    });
    const names = rows.map((r) => r.name);
    ok(`${tag} 削除は文字のないゴミ箱のアイコン(SVG 1つ、読み上げから隠す、文字の色で描く)で、名前と title がある(${rows.length}個)`, rows.length === 8 && rows.every((r) => r.text === '' && r.svg === 1 && r.hidden === 'true' && r.stroke === r.color && r.iw >= 12 && r.title === '削除')
      && names.filter((n) => /^削除: ./.test(n)).length === 6 && names.filter((n) => /^カテゴリを削除: /.test(n)).length === 2, rows);
    ok(`${tag} 削除は 24px 以上で、「編集」(44px)より小さく(面積 0.6 倍未満)、隣の要素(隠れた「編集」を含む)と 12px 以上離れ、「編集」と縦位置がそろい、行に収まる`, rows.every((r) => r.w >= 24 && r.h >= 24 && r.edit && r.eh === 44 && r.w * r.h < r.ew * r.eh * 0.6 && r.gap >= 12 && r.editGap >= 12 && r.mid <= 1 && r.inside), rows);
    ok(`${tag} アイコンの色は、ボタンと行の背景の両方に対して 4.5:1 以上`, rows.every((r) => r.contrast >= 4.5 && r.onRow >= 4.5), rows.map((r) => [r.contrast.toFixed(2), r.onRow.toFixed(2)]));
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
