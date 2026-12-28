// 2つのタブの下書き、削除の取り消し、画面下の通知、Favicon
const http = require('http');
const { FILE, SOURCE: source, launch, fileUrl, appUrl, shot, ok, main, inAdd, fillAdd, submitAdd, openEdit } = require('../lib/support');

main(async () => {
  const APP = await appUrl();
  const browser = await launch();
  const errors = [];
  const watch = (c) => { c.setDefaultTimeout(5000); c.on('page', (p) => { p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); }); }); return c; };
  const context = async (o = {}) => watch(await browser.newContext(o));
  const open = async (c, init) => { const p = await c.newPage(); if (init) await p.addInitScript(init); await p.goto(APP); await p.waitForSelector('#main:not([hidden])'); return p; };
  const shut = async (p) => { const d = p.waitForEvent('close'); await p.close({ runBeforeUnload: true }); await d; };
  const titles = async (p) => (await p.locator('.title').allTextContents()).sort().join();
  const add = async (p, t) => { await fillAdd(p, '#add-title', t); await submitAdd(p); };
  const manage = (p) => p.evaluate(() => { document.querySelector('#categories').open = true; });
  const saved = (p) => p.waitForTimeout(600);        // 下書きの保存と、別タブへの反映を待つ
  const edit = (p, t) => openEdit(p.locator(`[aria-label="編集: ${t}"]`));
  // 追加欄はモーダルの中にあるため、開いて操作してから閉じる
  const via = (p, sel, fn) => (sel.startsWith('#add-') ? inAdd(p, fn) : fn());
  const run = async (name, o, fn) => { const c = await context(o); try { await fn(c); } catch (e) { ok(`${name}: 途中で止まらない`, false, String(e.message).split('\n')[0]); } await c.close(); };

  // ---- 1. 2つのタブの下書き ----
  for (const [name, input, submit, other] of [
    ['追加フォーム', '#add-title', '#add-form button[type=submit]', async (p) => { await fillAdd(p, '#add-due', '2027-05-06'); await inAdd(p, () => p.selectOption('#add-priority', 'high')); }],
    ['カテゴリ名の欄', '#category-name', '#category-form button', null],
  ]) {
    await run(`${name}・別の内容`, {}, async (c) => {
      let a = await open(c); const b = await open(c); await manage(a); await manage(b);
      await via(a, input, () => a.fill(input, 'Aの入力')); if (other) await other(a); await saved(a);
      await via(b, input, () => b.fill(input, 'Bの入力')); await saved(b);
      await via(b, submit, () => b.click(submit)); await saved(a);
      const rest = async () => await a.inputValue(input) === 'Aの入力' && (!other || (await a.inputValue('#add-due') === '2027-05-06' && await a.inputValue('#add-priority') === 'high'));
      ok(`${name}: 別の内容なら、片方で追加しても入力が残る`, await rest(), await a.inputValue(input));
      ok(`${name}: 追加した側は空になる`, await b.inputValue(input) === '');
      await shut(a); await shut(b); a = await open(c);
      ok(`${name}: 残った入力を開き直して復元できる`, await rest(), await a.inputValue(input));
    });
    await run(`${name}・通知がまとめて届く`, {}, async (c) => {
      // B の保存と追加の通知が届かず、次に保存先を読んだときに結果だけを見る場合
      const deaf = () => { window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true); BroadcastChannel.prototype.addEventListener = () => {}; };
      const a = await open(c, deaf); const b = await open(c); await manage(a); await manage(b);
      await via(a, input, () => a.fill(input, 'Aの入力')); await saved(a); await via(b, input, () => b.fill(input, 'Bの入力')); await saved(b); await via(b, submit, () => b.click(submit)); await saved(b);
      await a.selectOption('#sort', 'due'); await saved(a);
      ok(`${name}: 追加の結果だけが後から届いても入力が残る`, await a.inputValue(input) === 'Aの入力', await a.inputValue(input));
    });
    await run(`${name}・同じ下書き`, {}, async (c) => {
      const a = await open(c); await manage(a); await via(a, input, () => a.fill(input, '共通の下書き')); await saved(a);
      const b = await open(c); await manage(b); const both = await b.inputValue(input) === '共通の下書き';
      await via(b, submit, () => b.click(submit)); await saved(a);
      ok(`${name}: 同じ下書きなら、もう片方も空になる`, both && await a.inputValue(input) === '');
      await shut(a); await shut(b); const d = await open(c);
      ok(`${name}: 同じ下書きは復活しない`, await d.inputValue(input) === '');
    });
  }
  for (const end of ['保存', 'キャンセル']) {
    await run(`編集フォーム・${end}`, {}, async (c) => {
      let a = await open(c); await add(a, '対象'); await saved(a); const b = await open(c);
      await edit(a, '対象'); await a.fill('.edit textarea', 'Aのメモ'); await saved(a);
      await edit(b, '対象'); await b.fill('.edit input[type=text]', 'Bの題名'); await saved(b);
      await b.locator('.edit').getByRole('button', { name: end }).click(); await saved(a);
      const shown = await a.inputValue('.edit textarea') === 'Aのメモ';
      await shut(a); await shut(b); a = await open(c);
      ok(`編集フォーム: 別のタブで${end}しても、こちらの入力が残り復元できる`, shown && await a.locator('.edit').count() === 1 && await a.inputValue('.edit textarea') === 'Aのメモ');
    });
  }
  await run('カテゴリの編集欄', {}, async (c) => {
    const box = '#category-list form input[type=text]';
    let a = await open(c); await manage(a); await a.fill('#category-name', '分類'); await a.press('#category-name', 'Enter'); await saved(a);
    const b = await open(c); await manage(b);
    await openEdit(a.locator('[aria-label="カテゴリを編集: 分類"]')); await a.fill(box, 'Aの名前'); await saved(a);
    await openEdit(b.locator('[aria-label="カテゴリを編集: 分類"]')); await b.locator('#category-list form').getByLabel('茶').check(); await saved(b);
    await b.locator('#category-list form').getByRole('button', { name: '保存' }).click(); await saved(a);
    await shut(a); await shut(b); a = await open(c);
    ok('カテゴリの編集欄: 別のタブで保存しても、こちらの入力を復元できる', await a.locator(box).count() === 1 && await a.inputValue(box) === 'Aの名前');
  });

  // 復元しただけのタブは、古い途中の内容を保存し直さない
  const box = '#category-list form input[type=text]';
  const makeCategory = async (p) => { await manage(p); await p.fill('#category-name', '分類'); await p.press('#category-name', 'Enter'); };
  const fields = [
    ['追加欄', '#add-title', null, null],
    ['新しいカテゴリ名', '#category-name', manage, null],
    ['TODO の編集欄', '.edit textarea', (p) => edit(p, '対象'), (p) => add(p, '対象')],
    ['カテゴリの編集欄', box, (p) => openEdit(p.locator('[aria-label="カテゴリを編集: 分類"]')), makeCategory],
  ];
  const submit = (p, input) => via(p, input, () => p.locator(input).locator('xpath=ancestor::form').locator('button[type=submit]').click());
  // 開き直したときに、復元された入力が何もないこと
  const clean = async (c) => { const p = await open(c); const left = [await p.inputValue('#add-title'), await p.inputValue('#category-name'), await p.locator('.edit').count(), await p.locator(box).count(), await p.textContent('#message')]; return [left.join() === ',,0,0,', left.join()]; };
  for (const [name, input, begin, prepare] of fields) {
    await run(`${name}・復元しただけのタブ`, {}, async (c) => {
      const a = await open(c); await prepare?.(a); await begin?.(a); await via(a, input, () => a.fill(input, 'abc')); await saved(a);
      const b = await open(c); const restored = await b.inputValue(input) === 'abc';
      await via(a, input, () => a.fill(input, 'abcdef')); await saved(a); await submit(a, input); await saved(b);
      const emptied = prepare ? true : await b.inputValue(input) === '';
      await shut(a); await shut(b); const [none, left] = await clean(c);
      ok(`${name}: 復元しただけのタブが、書き足す前の内容を残さない`, restored && emptied && none, JSON.stringify([restored, emptied, left]));
    });
    await run(`${name}・復元後に入力したタブ`, {}, async (c) => {
      const a = await open(c); await prepare?.(a); await begin?.(a); await via(a, input, () => a.fill(input, 'abc')); await saved(a);
      const b = await open(c); await via(b, input, () => b.fill(input, 'Bで書き換え')); await saved(b);
      await via(a, input, () => a.fill(input, 'abcdef')); await saved(a); await submit(a, input); await saved(b);
      await shut(a); await shut(b); const d = await open(c);
      ok(`${name}: 復元後に自分で入力した内容は残り、復元できる`, await d.locator(input).count() === 1 && await d.inputValue(input) === 'Bで書き換え');
    });
  }
  // 復元しただけの編集フォームは、別のタブで保存か取り消しをすると閉じる (#6)
  for (const [name, input, begin, prepare, shown, before] of [
    ['TODO の編集', '.edit textarea', (p) => edit(p, '対象'), (p) => add(p, '対象'), '.item .memo', ''],
    ['カテゴリの編集', box, (p) => openEdit(p.locator('[aria-label="カテゴリを編集: 分類"]')), makeCategory, '#category-list .tag', '分類'],
  ]) {
    const press = (p, end) => p.locator(input).locator('xpath=ancestor::form').getByRole('button', { name: end }).click();
    for (const end of ['保存', 'キャンセル']) for (const inside of [false, true]) {
      await run(`${name}・${end}で閉じる`, {}, async (c) => {
        const a = await open(c); await prepare(a); await begin(a); await a.fill(input, 'abc'); await saved(a);
        const b = await open(c); const restored = await b.inputValue(input) === 'abc'; await b.focus(inside ? input : '#search');
        await a.fill(input, 'abcdef'); await saved(a); await press(a, end); await saved(b);
        const got = [restored, await b.locator(input).count(), await b.locator(shown).textContent(), await b.evaluate(() => document.activeElement.id || document.activeElement.textContent)];
        const want = [true, 0, end === '保存' ? 'abcdef' : before, inside ? '編集' : 'search'];
        ok(`${name}: 復元しただけのフォームは、別のタブの${end}で閉じる(フォーカスは${inside ? '「編集」ボタンへ移す' : 'ほかの欄から奪わない'})`, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
        await shut(a); await shut(b); const [none, left] = await clean(c); const d = await open(c);
        ok(`${name}: ${end}で閉じた後、開き直しても内容が正しい`, none && await d.locator(shown).textContent() === want[2], left);
      });
    }
    // 変換を始めた直後で input がまだ届いていない間に、別のタブで保存された場合。変換の開始と終了はイベントで再現する
    for (const [what, texts, stays] of [['入力せずに終える', [], false], ['取り消して元に戻す', ['abcか', 'abc'], false], ['入力して確定する', ['abcか'], true]]) {
      await run(`${name}・変換中(${what})`, {}, async (c) => {
        const a = await open(c); await prepare(a); await begin(a); await a.fill(input, 'abc'); await saved(a);
        const b = await open(c); await b.focus(input); const compose = (type) => b.locator(input).dispatchEvent(type, { bubbles: true });
        await compose('compositionstart'); await a.fill(input, 'abcdef'); await saved(a); await press(a, '保存'); await saved(b);
        const during = await b.locator(input).count(); for (const text of texts) { await b.fill(input, text); await saved(b); }
        await compose('compositionend'); await saved(b);
        const got = [during, await b.locator(input).count(), await b.locator(shown).textContent()];
        ok(`${name}: 変換中は閉じず、${what}と${stays ? '入力を残す' : '閉じて'}、画面の更新も止まらない`, JSON.stringify(got) === JSON.stringify([1, stays ? 1 : 0, 'abcdef']) && (!stays || await b.inputValue(input) === texts.at(-1)), JSON.stringify(got));
        await shut(a); await shut(b); const d = await open(c);
        ok(`${name}: 変換中(${what})の後に開き直すと、${stays ? '入力を復元する' : '古い下書きが残らない'}`, await d.locator(input).count() === (stays ? 1 : 0) && (!stays || await d.inputValue(input) === texts.at(-1)));
      });
    }
    await run(`${name}・入力したフォーム`, {}, async (c) => {
      const a = await open(c); await prepare(a); await begin(a); await a.fill(input, 'abc'); await saved(a);
      const b = await open(c); const restored = await b.inputValue(input) === 'abc'; await press(b, 'キャンセル'); await saved(a);
      ok(`${name}: このタブで入力したフォームは、別のタブで復元した同じ内容が取り消されても閉じない`, restored && await a.locator(input).count() === 1 && await a.inputValue(input) === 'abc');
    });
  }
  await run('追加後に別タブの下書きを復元', {}, async (c) => {
    // 一度追加して「入力した」記録が消えたタブで、他のタブの下書きが追加される場合
    const b = await open(c); await add(b, '先に追加'); await saved(b); const a = await open(c);
    await fillAdd(a, '#add-title', 'abc'); await saved(a); await fillAdd(a, '#add-title', 'abcdef'); await saved(a); await inAdd(a, () => a.click('#add-form button[type=submit]')); await saved(b);
    await shut(a); await shut(b); const [none, left] = await clean(c); ok('追加済みのタブは、他のタブの下書きを残さない', none, left);
  });
  await run('復元した編集を削除して元に戻す', {}, async (c) => {
    const a = await open(c); await add(a, '対象'); await a.click('.item .status', { button: 'right' }); await edit(a, '対象'); await a.fill('.edit textarea', 'abc'); await saved(a);
    const b = await open(c); await b.click('#clear-done'); await b.click('#undo-button'); await saved(b);
    const back = await b.inputValue('.edit textarea') === 'abc';
    await a.fill('.edit textarea', 'abcdef'); await saved(a); await submit(a, '.edit textarea'); await saved(b);
    await shut(a); await shut(b); const [none, left] = await clean(c);
    ok('復元しただけの編集は、削除して元に戻しても古い内容を残さない', back && none, JSON.stringify([back, left]));
  });
  await run('入力した編集を削除して元に戻す', {}, async (c) => {
    const a = await open(c); await add(a, '対象'); await a.click('.item .status', { button: 'right' }); await edit(a, '対象'); await a.fill('.edit textarea', 'Aのメモ'); await a.click('#clear-done'); await a.click('#undo-button'); await saved(a);
    const b = await open(c); await b.fill('.edit textarea', 'Bのメモ'); await saved(b); await submit(b, '.edit textarea'); await saved(a);
    await shut(a); await shut(b); const d = await open(c);
    ok('自分で入力した編集は、元に戻した後も別のタブの保存で失われない', await d.locator('.edit').count() === 1 && await d.inputValue('.edit textarea') === 'Aのメモ');
  });
  await run('復元しただけのタブでカテゴリが消えた', {}, async (c) => {
    const a = await open(c); await makeCategory(a); await inAdd(a, () => a.locator('#add-categories').getByLabel('分類').check()); await fillAdd(a, '#add-title', 'abc'); await saved(a);
    const b = await open(c); await manage(b); await fillAdd(a, '#add-title', 'abcdef'); await saved(a); await shut(a);
    await b.click('[aria-label="カテゴリを削除: 分類"]'); await saved(b); await shut(b); const d = await open(c);
    ok('復元しただけのタブが、カテゴリの削除をきっかけに新しい下書きを上書きしない', await d.inputValue('#add-title') === 'abcdef', await d.inputValue('#add-title'));
  });

  // ---- 2. 編集中の削除と「元に戻す」 ----
  await run('一括削除', {}, async (c) => {
    let p = await open(c); await manage(p);
    for (const n of ['甲', '乙']) { await p.fill('#category-name', n); await p.press('#category-name', 'Enter'); }
    await inAdd(p, () => p.locator('#add-categories').getByLabel('甲').check()); await add(p, '済1'); await add(p, '済2'); await add(p, '未完了');
    for (const t of ['済1', '済2']) await p.locator('.item', { hasText: t }).locator('.status').click({ button: 'right' });
    await edit(p, '済1'); let f = p.locator('.edit');
    await f.locator('input[type=text]').fill('題名の途中'); await f.locator('input[type=date]').fill('2027-08-09'); await f.locator('select').selectOption('low'); await f.locator('textarea').fill('メモの途中');
    await f.getByLabel('甲').uncheck(); await f.getByLabel('乙').check();
    await p.click('#clear-done'); const gone = await titles(p) === '未完了' && await p.locator('.edit').count() === 0;
    await p.click('#undo-button');
    const back = async () => await p.locator('.edit').count() === 1 && await f.locator('input[type=text]').inputValue() === '題名の途中' && await f.locator('input[type=date]').inputValue() === '2027-08-09'
      && await f.locator('select').inputValue() === 'low' && await f.locator('textarea').inputValue() === 'メモの途中' && !await f.getByLabel('甲').isChecked() && await f.getByLabel('乙').isChecked();
    ok('一括削除を元に戻すと、TODO と編集中の全項目が戻る', gone && await titles(p) === ['済1', '済2', '未完了'].sort().join() && await back());
    await shut(p); p = await open(c); f = p.locator('.edit');
    ok('戻した編集内容は、直後に閉じても復元できる', await back());
    if (await f.count()) await f.getByRole('button', { name: '保存' }).click();
    ok('戻した編集内容を保存できる', await titles(p) === ['題名の途中', '済2', '未完了'].sort().join(), await titles(p));
  });
  await run('個別の削除', {}, async (c) => {
    const p = await open(c); await add(p, '対象'); await edit(p, '対象');
    ok('編集中の TODO の削除ボタンは出ない(個別の削除では失われない)', !await p.locator('[aria-label="削除: 対象"]').isVisible());
    await p.locator('.edit').getByRole('button', { name: 'キャンセル' }).click(); await p.click('[aria-label="削除: 対象"]'); await p.click('#undo-button');
    ok('編集していなければ、元に戻しても編集欄は開かない', await titles(p) === '対象' && await p.locator('.edit').count() === 0);
  });

  // ---- 3. 通知が多いときの「元に戻す」 ----
  for (const [width, height] of [[360, 640], [360, 400], [740, 340], [1000, 700]]) {
    await run(`通知 ${width}x${height}`, { viewport: { width, height } }, async (c) => {
      // 壊れたデータ・読み込み失敗・保存失敗の通知を重ねる
      const p = await open(c, () => {
        if (!sessionStorage.seeded) { sessionStorage.seeded = 1; localStorage.setItem('local-todo:data', '{broken'); }
        window.fail = () => { Storage.prototype.setItem = () => { throw new Error('quota'); }; IDBObjectStore.prototype.put = () => { throw new Error('quota'); }; };
      });
      await add(p, '消す'); await saved(p); await p.evaluate(() => window.fail());
      await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from('{') });
      await p.click('[aria-label="削除: 消す"]'); await saved(p);
      const m = await p.evaluate(() => {
        const hit = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === document.querySelector(q); };
        // 通知のうち、スクロール領域の外に切り取られて見えない部分は除いて比べる
        const box = (e) => e.getBoundingClientRect(); const area = box(document.querySelector('#notices').parentElement); const undo = box(document.querySelector('#undo'));
        const overlap = [...document.querySelectorAll('.notice')].map(box).some((n) => Math.min(n.bottom, area.bottom) > undo.top + 0.5 && Math.max(n.top, area.top) < undo.bottom - 0.5);
        return { overlap, notices: document.querySelectorAll('.notice').length, undo: hit('#undo-button'), close: hit('#undo-close'), dock: document.querySelector('#dock').getBoundingClientRect().height / innerHeight, wide: document.documentElement.scrollWidth <= innerWidth };
      });
      ok(`${width}x${height}: 通知${m.notices}件でも「元に戻す」が見えて押せ、見えている通知と重ならない`, m.notices === 3 && !m.overlap && m.undo && m.close && m.dock <= 0.61 && m.wide, JSON.stringify(m));
      if (width === 360) await p.screenshot({ path: shot(`undo-${height}.png`) });
      const b = await p.locator('#undo-button').boundingBox(); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      ok(`${width}x${height}: 押すと元に戻る`, await titles(p) === '消す');
      const n = await p.locator('.notice').count(); await p.locator('#notices').getByText('閉じる').last().click();
      ok(`${width}x${height}: 隠れた通知もスクロールして閉じられる`, await p.locator('.notice').count() === n - 1);
    });
  }

  // ---- 通知の遅れと読み上げの予防 (#7) ----
  // lost が true の間、離したことをアプリに届かなくする
  const lossy = () => {
    window.lost = false;
    for (const type of ['pointerup', 'pointercancel', 'click']) window.addEventListener(type, (e) => { if (window.lost) e.stopImmediatePropagation(); }, true);
    window.fail = () => { Storage.prototype.setItem = () => { throw new Error('quota'); }; IDBObjectStore.prototype.put = () => { throw new Error('quota'); }; };
  };
  // ポインターやキーを使わずに TODO を追加し、保存を失敗させる
  const failToSave = (p) => p.evaluate(() => { window.fail(); document.querySelector('#add-title').value = '保存できない'; document.querySelector('#add-form').requestSubmit(); });
  const warned = (p) => p.locator('.notice', { hasText: '変更を保存できませんでした' }).count();
  for (const [name, act] of [['マウスを動かす', (p) => p.mouse.move(9, 9)], ['キーを押す', (p) => p.keyboard.press('Tab')]]) {
    await run(`離したことが届かない・${name}`, {}, async (c) => {
      const p = await open(c, lossy); await p.mouse.move(5, 5); await p.evaluate(() => { window.lost = true; });
      await p.mouse.down(); await p.mouse.up(); await failToSave(p); await p.waitForTimeout(300); await act(p); await p.waitForTimeout(100);
      ok(`離したことが届かなくても、次に${name}と保存失敗の通知が出る`, await warned(p) === 1);
    });
  }
  await run('長押し', {}, async (c) => {
    const p = await open(c, lossy); await p.mouse.move(5, 5); await p.mouse.down(); await failToSave(p); await p.mouse.move(9, 9); await p.keyboard.press('Shift'); await p.waitForTimeout(1500);
    const during = await warned(p); await p.mouse.up(); await p.waitForTimeout(200);
    ok('押している間は、動かしても通知を出さず、離すと出す', during === 0 && await warned(p) === 1, String(during));
  });
  await run('保存先の状態の読み上げ', {}, async (c) => {
    const p = await open(c, () => { window.failLocal = () => { Storage.prototype.setItem = () => { throw new Error('quota'); }; }; });
    const look = () => p.evaluate(() => {
      const text = document.querySelector('#store-status'), live = text.closest('[role="status"]'); window.live ??= live;
      return [live === window.live && live.checkVisibility(), text.checkVisibility(), text.textContent.includes('localStorage'), live.getBoundingClientRect().height > 0];
    });
    const before = await look(); await p.evaluate(() => window.failLocal()); await add(p, '片方だけ'); await saved(p); const after = await look();
    await p.click('#store-close'); const closed = await look();
    const got = JSON.stringify([before, after, closed]);
    ok('role="status" の要素は常に表示状態で、文言は後から入り、閉じると高さも残らない', got === JSON.stringify([[true, false, false, false], [true, true, true, true], [true, false, true, false]]), got);
  });

  // ---- 閉じた保存失敗の通知 (#55) と、IndexedDB を使えないときの案内 (#56) ----
  // window.down に ls / db を入れた保存先への書き込みを失敗させ、localStorage への書き込みを試した回数を数える
  const breakable = () => {
    window.down = ''; window.tries = 0; const set = Storage.prototype.setItem, put = IDBObjectStore.prototype.put;
    Storage.prototype.setItem = function (...a) { window.tries++; if (window.down.includes('ls')) throw new Error('quota'); return set.apply(this, a); };
    IDBObjectStore.prototype.put = function (...a) { if (window.down.includes('db')) throw new Error('quota'); return put.apply(this, a); };
  };
  const down = (p, which) => p.evaluate((x) => { window.down = x; window.tries = 0; }, which);
  const dismiss = (p) => p.locator('.notice', { hasText: '変更を保存できませんでした' }).getByRole('button', { name: '閉じる' }).click();
  // 再試行が2回以上済むのを待つ
  const retried = async (p) => { await p.evaluate(() => { window.tries = 0; }); await p.waitForFunction(() => window.tries >= 2, null, { timeout: 15000 }); await p.waitForTimeout(200); };
  await run('閉じた保存失敗の通知', {}, async (c) => {
    const asked = []; c.on('page', (p) => p.on('dialog', (d) => { asked.push(d.type()); d.accept().catch(() => {}); }));
    let p = await open(c, breakable); await add(p, '対象'); await saved(p);
    await down(p, 'ls db'); await add(p, '変更1'); await saved(p); const first = await warned(p);
    await dismiss(p); await retried(p);
    ok('閉じた後は、再試行だけでは通知を出さない', first === 1 && await warned(p) === 0, String(first));
    await p.locator('.item', { hasText: '変更1' }).locator('.status').click(); await p.mouse.move(5, 5); await saved(p); const again = await warned(p); await retried(p);
    ok('閉じた後に新しく変更した内容が保存できなければ、また出し、閉じるまで残す', again === 1 && await warned(p) === 1, String(again));
    await dismiss(p); await openEdit(p.locator('[aria-label="編集: 対象"]')); await p.fill('.edit textarea', '途中'); await saved(p);
    ok('下書きの保存の失敗でも、また出す', await warned(p) === 1);
    await dismiss(p); await p.locator('.edit').getByRole('button', { name: 'キャンセル' }).click(); await p.click('[aria-label="削除: 対象"]'); await saved(p);
    ok('削除の保存の失敗でも、また出す', await warned(p) === 1);
    await down(p, ''); await p.waitForFunction(() => !document.querySelector('.notice'), null, { timeout: 10000 });
    ok('保存できると、開いている通知が消える', await warned(p) === 0);
    await down(p, 'ls db'); await add(p, '変更2'); await saved(p); await dismiss(p); await down(p, ''); await p.waitForFunction(() => window.tries > 0, null, { timeout: 10000 }); await saved(p);
    await down(p, 'ls db'); await add(p, '変更3'); await saved(p);
    ok('閉じている間に保存できた後、また失敗したら出す', await warned(p) === 1);
    await dismiss(p); await retried(p); const quiet = await warned(p), before = asked.length; await p.reload(); await p.waitForSelector('#main:not([hidden])');
    ok('通知を閉じていても、ページを閉じる前の確認は出す', quiet === 0 && before === 0 && asked.join() === 'beforeunload', JSON.stringify([quiet, before, asked]));
  });
  // ---- 状態ボタンを続けて押す間の通知 (#58) ----
  // 画面の下端に状態ボタンがある行を用意し、通知が出た時刻を記録する。時刻は、最初に押してからの ms
  const lowRow = async (c, which) => {
    const p = await open(c, breakable); const todos = Array.from({ length: 14 }, (_, i) => ({ id: `t${i}`, title: `T${i}`, due: '', priority: 'mid', memo: '', done: false, status: 'open', createdAt: 100 - i, categories: [] }));
    await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, categories: [], todos })) }); await saved(p);
    const b = p.locator('[data-id=t6] .status'); await b.evaluate((n) => scrollBy(0, n.getBoundingClientRect().bottom - innerHeight + 15)); await p.waitForTimeout(100);
    await p.evaluate(() => {
      window.shownAt = null; window.addEventListener('pointerdown', () => { window.firstAt ??= performance.now(); }, true);
      new MutationObserver(() => { if (window.shownAt === null && (document.querySelector('.notice') || !document.querySelector('#store-notice').hidden)) window.shownAt = Math.round(performance.now() - window.firstAt); }).observe(document.querySelector('#dock'), { childList: true, subtree: true, attributes: true });
    });
    await down(p, which); const r = await b.boundingBox(); return { p, b, x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const shownAt = (p) => p.waitForFunction(() => window.shownAt, null, { timeout: 6000 }).then((h) => h.jsonValue(), () => null);
  // 通知が、その場所を覆う位置に出ていること(覆わなければ、確認にならない)
  const covered = (p, x, y) => p.evaluate(([a, b]) => document.elementFromPoint(a, b)?.closest('#dock') !== null, [x, y]);
  const states = (p) => p.locator('.item').evaluateAll((l) => l.filter((n) => n.querySelector('.status').dataset.status !== 'open').map((n) => `${n.dataset.id}:${n.querySelector('.status').dataset.status}`).join());
  const wide = { viewport: { width: 1000, height: 700 } }, phone = { hasTouch: true, isMobile: true, viewport: { width: 390, height: 700 } };
  for (const [name, o, press, want] of [
    ['左クリック', wide, (p, x, y) => p.mouse.click(x, y), 't6:close'],
    ['右クリック', wide, (p, x, y) => p.mouse.click(x, y, { button: 'right' }), 't6:inprogress'],
    ['タップ', phone, (p, x, y) => p.touchscreen.tap(x, y), 't6:close'],
  ]) for (const [which, broken] of [['ls', '片方'], ['ls db', '両方']]) for (const gap of [0, 100, 400]) {
    await run(`続けて${name}・${broken}・${gap}ms`, o, async (c) => {
      const { p, x, y } = await lowRow(c, which); await press(p, x, y); await p.waitForTimeout(gap); await press(p, x, y);
      const got = await states(p), at = await shownAt(p), over = await covered(p, x, y);
      ok(`${broken}に保存できないとき、${gap}ms 間隔の2回目の${name}も効き、通知は約2秒以内に出る`, got === want && at !== null && at < 2700 && over, JSON.stringify([got, at, over]));
    });
  }
  for (const [name, o, press] of [['クリック', wide, (p, x, y) => p.mouse.click(x, y)], ['タップ', phone, (p, x, y) => p.touchscreen.tap(x, y)]]) await run(`1回だけ${name}`, o, async (c) => {
    const { p, x, y } = await lowRow(c, 'ls db'); await press(p, x, y); const at = await shownAt(p);
    ok(`1回だけの${name}なら、ポインターを動かさなくても約1秒で通知を出す`, at >= 900 && at < 1700, String(at));
  });
  await run('押し続ける', wide, async (c) => {
    const { p, x, y } = await lowRow(c, 'ls db'); for (let i = 0; i < 12; i++) { await p.mouse.click(x, y); await p.waitForTimeout(250); }
    const at = await shownAt(p); ok('押し続けても、保存失敗の通知は約2秒以内に出る', at !== null && at < 2700 && await warned(p) === 1, String(at));
  });
  await run('待つのをやめる', wide, async (c) => {
    for (const [name, leave] of [['マウスをボタンの外へ動かす', (p, x, y) => p.mouse.move(x + 300, y - 200)], ['キーを押す', (p) => p.keyboard.press('Tab')], ['ウィンドウを切り替える', (p) => p.evaluate(() => { window.dispatchEvent(new Event('blur')); })]]) {
      const { p, x, y } = await lowRow(c, 'ls db'); await p.mouse.click(x, y); await p.waitForTimeout(300); const early = await p.evaluate(() => window.shownAt); await leave(p, x, y); await p.waitForTimeout(100);
      ok(`${name}と、待っていた通知をすぐ出す`, early === null && await warned(p) === 1, String(early)); await p.close();
    }
    const { p, b } = await lowRow(c, 'ls db'); await b.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
    ok('キーボードで状態を変えたときは、通知を待たせない', await states(p) === 't6:inprogress' && await warned(p) === 1);
  });
  for (const [name, o, press] of [['クリック', wide, (l) => l.click()], ['タップ', phone, (l) => l.tap()]]) await run(`通知を閉じる・${name}`, o, async (c) => {
    const { p } = await lowRow(c, 'ls db'); await add(p, '変更'); await saved(p); const before = await warned(p); const top = p.locator('[data-id=t0] .status'); await top.evaluate((n) => n.scrollIntoView({ block: 'start' })); await press(top);
    await press(p.locator('.notice', { hasText: '変更を保存できませんでした' }).getByRole('button', { name: '閉じる' })); await p.waitForTimeout(100);
    ok(`状態ボタンの直後に通知の「閉じる」を${name}しても、すぐ閉じる`, before === 1 && await warned(p) === 0 && await states(p) === 't0:inprogress');
  });

  const advice = '開き直すと TODO が表示されないことがあるため、JSON に書き出してください。';
  for (const [which, name, want] of [['db', 'IndexedDB', `ブラウザの保存先のうち1つ(IndexedDB)を使えないため、もう片方だけに保存しています。${advice}`], ['ls', 'localStorage', 'ブラウザの保存先のうち控え(localStorage)を使えないため、もう片方だけに保存しています。']]) {
    for (const colorScheme of ['light', 'dark']) await run(`${name} だけ使えない・${colorScheme}`, { viewport: { width: 360, height: 640 }, colorScheme }, async (c) => {
      const p = await open(c, breakable); await down(p, which); await add(p, '変更1'); await saved(p);
      const m = await p.evaluate(() => {
        const lum = (v) => { const [r, g, b] = v.match(/[\d.]+/g).map((n) => { n /= 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const box = document.querySelector('#store-notice'), text = document.querySelector('#store-status'), r = box.getBoundingClientRect(), s = getComputedStyle(box), [a, b] = [s.color, s.backgroundColor].map(lum).sort((x, y) => y - x);
        return { text: text.textContent, height: Math.round(r.height), inside: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && text.scrollWidth <= text.clientWidth && document.documentElement.scrollWidth <= innerWidth, contrast: (a + 0.05) / (b + 0.05) };
      });
      ok(`${name} だけ使えないときの文言が、360px の${colorScheme}で画面の3分の1以下の高さに収まり、読める`, m.text === want && m.inside && m.height <= 640 / 3 && m.contrast >= 4.5, JSON.stringify(m));
      await p.click('#store-close'); await add(p, '変更2'); await p.waitForTimeout(4500);
      ok(`${name} だけ使えないときの通知は、閉じた後に変更しても時間がたっても、繰り返し出ない(${colorScheme})`, await p.locator('#store-notice').isHidden());
    });
  }

  // ---- 4. Favicon ----
  const csp = source.match(/Content-Security-Policy" content="([^"]*)"/)[1];
  ok('CSP に足したのは img-src data: と、版の確認の connect-src 1か所だけ', csp === "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src https://raw.githubusercontent.com/teqnika/localtaskmgr/main/version.json", csp);
  const icons = [...source.matchAll(/<link\b[^>]*rel="([^"]*icon[^"]*)"[^>]*href="([^"]*)"/g)];
  ok('アイコンは SVG の data: URI が1つだけ', icons.length === 1 && icons[0][1] === 'icon' && icons[0][2].startsWith('data:image/svg+xml,'));
  // headless shell は Favicon を読まないため、通常の Chromium(新しい headless)で、対照のページと比べる
  let full = null;
  try { full = await launch({ channel: 'chromium' }); } catch (e) { console.log('INFO 通常の Chromium を起動できない:', String(e.message).split('\n')[0]); }
  const asked = [];
  const server = http.createServer((q, res) => {
    asked.push(q.url); const body = { '/': source, '/control': '<!DOCTYPE html><title>対照</title>' }[q.url];
    res.writeHead(body ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }); res.end(body);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done)); const HTTP = `http://127.0.0.1:${server.address().port}`;
  for (const [label, b] of [['headless shell', browser], ['通常の Chromium', full]]) {
    if (!b) continue;
    for (const [scheme, url] of [['file://', fileUrl(FILE)], ['http', HTTP + '/']]) {
      const c = watch(await b.newContext()); const p = await c.newPage(); const outside = []; const n = errors.length; asked.length = 0;
      p.on('request', (q) => { if (q.url() !== url && !/^(data|blob):/.test(q.url())) outside.push(q.url()); });
      await p.addInitScript(() => { window.csp = []; document.addEventListener('securitypolicyviolation', (e) => window.csp.push(e.violatedDirective + e.blockedURI)); });
      await p.goto(url); await p.waitForSelector('#main:not([hidden])');
      // 同じ CSP の下で、アイコンの画像を実際に読み込めるか
      const size = await p.evaluate(() => new Promise((done) => { const i = new Image(); i.onload = () => done(i.width); i.onerror = () => done(0); i.src = document.querySelector('link[rel=icon]')?.href ?? ''; }));
      await p.waitForTimeout(700); const violations = await p.evaluate(() => window.csp);
      ok(`${label} ${scheme}: 画像を読め、CSP 違反・エラー・外部通信がない`, size > 0 && !violations.length && errors.length === n && !outside.length, JSON.stringify([size, violations, errors.slice(n), outside]));
      if (scheme === 'http') ok(`${label} http: サーバーへのリクエストはページ本体だけ`, asked.join() === '/', asked.join());
      await c.close();
    }
    asked.length = 0; const c = await b.newContext(); const p = await c.newPage(); await p.goto(HTTP + '/control'); await p.waitForTimeout(700); await c.close();
    console.log(`INFO ${label}: アイコン指定のない対照ページのリクエスト: ${asked.join()}`);
  }
  await full?.close(); server.close();
  if (icons.length) {
    const c = await browser.newContext({ deviceScaleFactor: 1, viewport: { width: 200, height: 160 } }); const p = await c.newPage();
    // 上段は 16px、下段は 32px。背景は左から、明るいタブ・灰色・暗いタブ・黒
    await p.setContent(`<body style="margin:0">${[16, 32].map((n) => `<div style="display:flex">${['#ffffff', '#dee1e6', '#35363a', '#000000'].map((bg) => `<div style="width:50px;height:80px;background:${bg};display:grid;place-items:center"><img width="${n}" height="${n}" src="${icons[0][2]}"></div>`).join('')}</div>`).join('')}`);
    const image = await p.screenshot(); await c.close();
    const z = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    await z.setContent(`<body style="margin:0"><img style="width:1000px;image-rendering:pixelated" src="data:image/png;base64,${image.toString('base64')}">`);
    await z.screenshot({ path: shot('favicon.png') });
  }
  ok('コンソールエラーなし', errors.length === 0, errors.join('\n'));
});
