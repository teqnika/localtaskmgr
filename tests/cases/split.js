// TODO の分割(#60)。追加される内容と並び、元の TODO が残ること、検証、下書き、2つのタブ、旧版との同時使用、JSON、画面の表示
const { FILE, OLDEST, oldVersion, main } = require('../lib/support');
const { mk, start } = require('../lib/harness');

main(async () => {
  const { eq, install, open, reload, shut, settle, idb, dump, titles, row, setDone, edit, delCat, importText, overflow, run, finish } = await start();
  const at = (c, f, o) => { install(f); return open(c, o); };
  const CATS = [{ id: 'c1', name: '仕事', color: 'blue' }, { id: 'c2', name: '家', color: 'pink' }];
  const load = (p, todos) => importText(p, JSON.stringify({ version: 1, categories: CATS, todos }));
  const SRC = { title: '元', due: '2030-01-02', priority: 'high', memo: '元のメモ', categories: ['c1', 'c2'] };
  const button = (p, t) => p.locator(`[aria-label="分割: ${t}"]`);
  const isOpen = (p) => p.evaluate(() => document.querySelector('#split-dialog').open);
  const submit = (p) => p.click('#split-form button[type=submit]');
  const split = async (p, t, text) => { await button(p, t).click(); await p.fill('#split-lines', text); await submit(p); };
  const order = (p) => p.locator('#list .title').allTextContents();
  const draft = async (c, id) => JSON.parse((await idb(c, {})).doc).cells[`draft:split:${id}`]?.v ?? null;
  const focused = (p) => p.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.id || document.activeElement.tagName);

  await run('分割', async (ctx) => {
    const c = await ctx(); const p = await at(c, FILE); await load(p, [mk('s', SRC), mk('x', { due: '2030-01-02', priority: 'high' })]);
    const before = (await dump(p)).todos.find((t) => t.id === 's');
    await split(p, '元', '  一つ目 \n\n \u3000\n二つ目 <b>x</b>\n三つ目\n');
    eq('件数を知らせる', await p.textContent('#message'), '3件の TODO に分割しました。');
    const d = await dump(p); const made = ['一つ目', '二つ目 <b>x</b>', '三つ目'].map((t) => d.todos.find((x) => x.title === t));
    eq('空の行を除き、前後の空白を取って、1行に1件ずつ作る', [d.todos.length, made.every(Boolean), await isOpen(p)], [5, true, false]);
    eq('期限、優先度、カテゴリを引き継ぎ、メモは空、状態は Open', made.map((t) => [t.due, t.priority, t.categories, t.memo, t.status, t.done]), Array(3).fill(['2030-01-02', 'high', ['c1', 'c2'], '', 'open', false]));
    eq('ID は重ならない', new Set(d.todos.map((t) => t.id)).size, 5);
    eq('元の TODO は変わらずに残る', d.todos.find((t) => t.id === 's'), before);
    for (const sort of ['due', 'priority', 'created']) { await p.selectOption('#sort', sort); eq(`${sort}: 書いた順に上から並ぶ`, (await order(p)).filter((t) => /つ目/.test(t)), ['一つ目', '二つ目 <b>x</b>', '三つ目']); }
    await settle(p); await reload(p); eq('再読み込みしても残る', (await dump(p)).todos, d.todos);
    await shut(p); const q = await at(c, FILE); eq('開き直しても残る', (await dump(q)).todos, d.todos);
    const other = await at(await ctx(), FILE); await importText(other, (await dump(q)).text); eq('JSON を別のプロファイルで読み込むと同じ内容', (await dump(other)).todos, d.todos);
    await setDone(row(q, '元'), true); await split(q, '元', 'Closed から');
    eq('Closed の TODO からも、Open の TODO を作れる(1行だけでもよい)', (await dump(q)).todos.filter((t) => ['Closed から', '元'].includes(t.title)).map((t) => t.status).sort(), ['close', 'open']);
    await q.locator('input[name=filter][value=done]').check({ force: true }); await split(q, '元', 'a\nb');
    eq('絞り込みで表示されないときは、そのことを知らせる', await q.textContent('#message'), '2件の TODO に分割しました(現在の絞り込みでは表示されません)。');
    await q.locator('input[name=filter][value=all]').check({ force: true }); await q.fill('#search', '元'); await split(q, '元', '元の1\nほか');
    eq('一部だけ表示されないときは、その件数を知らせる', await q.textContent('#message'), '2件の TODO に分割しました(現在の絞り込みでは1件が表示されません)。');
  });

  await run('入力画面とキーボード', async (ctx) => {
    const c = await ctx(); const p = await at(c, FILE); await load(p, [mk('s', SRC)]);
    await button(p, '元').focus(); await p.keyboard.press('Enter');
    eq('Enter で開き、元のタイトルを表示して、入力欄にフォーカスする', [await isOpen(p), await p.textContent('#split-title'), await focused(p)], [true, '元', 'split-lines']);
    await submit(p); eq('空のままではエラーを出し、作らない', [await p.textContent('#split-error'), await p.getAttribute('#split-lines', 'aria-invalid'), await titles(p), await focused(p)], ['タイトルを1件以上入力してください。', 'true', ['元'], 'split-lines']);
    await p.keyboard.press('Escape'); eq('Esc で閉じ、フォーカスが「分割」ボタンに戻る', [await isOpen(p), await focused(p)], [false, '分割: 元']);
    await p.keyboard.press('Space'); eq('開き直すとエラーは消えている', [await p.textContent('#split-error'), await p.getAttribute('#split-lines', 'aria-invalid')], ['', null]);
    await p.keyboard.type('n1'); await p.keyboard.press('Enter'); await p.keyboard.type('n2');
    await p.keyboard.press('Tab'); await p.keyboard.press('n'); eq('開いている間は、ボタンの上で n を押しても追加の画面が開かない', await p.evaluate(() => document.querySelector('#add-dialog').open), false);
    await p.keyboard.press('Tab'); await p.keyboard.press('Enter');
    eq('キーボードだけで分割でき、フォーカスが「分割」ボタンに戻る', [await titles(p), await focused(p)], [['n1', 'n2', '元'], '分割: 元']);
    await button(p, '元').click(); await p.fill('#split-lines', 'x'); await p.evaluate(() => { document.dispatchEvent(new CompositionEvent('compositionstart')); document.querySelector('#split-form').requestSubmit(); });
    eq('変換中は送信しない', [await isOpen(p), (await titles(p)).length], [true, 3]);
    await p.evaluate(() => document.dispatchEvent(new CompositionEvent('compositionend')));
  });

  await run('下書き', async (ctx) => {
    const c = await ctx(); let p = await at(c, FILE); await load(p, [mk('s', SRC), mk('u', { title: '別' })]);
    await button(p, '元').click(); await p.fill('#split-lines', 'あ\nい'); await p.click('#split-cancel');
    await button(p, '別').click(); eq('別の TODO の入力画面には出ない', await p.inputValue('#split-lines'), ''); await p.fill('#split-lines', 'う'); await p.keyboard.press('Escape');
    await button(p, '元').click(); eq('閉じても、開き直すと入力が残っている', await p.inputValue('#split-lines'), 'あ\nい');
    await p.fill('#split-lines', 'あ\nい\nえ'); await shut(p); p = await at(c, FILE);
    eq('開いたままページを閉じても、作られずに下書きが残り、画面は自動では開かない', [await titles(p), await isOpen(p)], [['元', '別'], false]);
    await button(p, '元').click(); eq('ページを開き直しても復元される', await p.inputValue('#split-lines'), 'あ\nい\nえ');
    await p.keyboard.press('Escape'); await p.locator('[aria-label="削除: 元"]').click(); await p.click('#undo-button'); await button(p, '元').click();
    eq('削除を元に戻すと、下書きも戻る', await p.inputValue('#split-lines'), 'あ\nい\nえ');
    await submit(p); await button(p, '元').click(); eq('分割した後は空になる', await p.inputValue('#split-lines'), ''); await p.keyboard.press('Escape');
    await button(p, '別').click(); await p.fill('#split-lines', ' \n'); await p.keyboard.press('Escape'); await settle(p); await shut(p);
    eq('分割した後と、空にした後は、保存データに下書きが残らない', [await draft(c, 's'), await draft(c, 'u')], [null, null]);
    p = await at(c, FILE); await button(p, '別').click(); await p.fill('#split-lines', 'z'); await p.keyboard.press('Escape'); await p.locator('[aria-label="削除: 別"]').click(); await settle(p); await shut(p);
    eq('TODO を削除すると、下書きも消える', await draft(c, 'u'), null);
  });

  await run('2つのタブ', async (ctx) => {
    const c = await ctx(); const a = await at(c, FILE); await load(a, [mk('s', SRC)]); await settle(a); const b = await at(c, FILE);
    await button(a, '元').click(); await a.fill('#split-lines', '1\n2');
    await edit(b, '元', async (f) => { await f.locator('input[type=date]').fill('2031-05-06'); }); await delCat(b, '仕事'); await settle(a);
    await submit(a); eq('開いている間に別のタブで変えた期限とカテゴリを引き継ぐ', (await dump(a)).todos.filter((t) => t.id !== 's').map((t) => [t.due, t.categories]), [['2031-05-06', ['c2']], ['2031-05-06', ['c2']]]);
    await button(a, '元').click(); await a.fill('#split-lines', '3'); await b.locator('[aria-label="削除: 元"]').click(); await settle(a);
    eq('開いている間に別のタブで削除されても、入力は残る', [await isOpen(a), await a.inputValue('#split-lines')], [true, '3']);
    await submit(a); await settle(b);
    eq('そのまま分割でき、元の TODO は復活しない', [await titles(a), await titles(b)], [['1', '2', '3'], ['1', '2', '3']]);
    eq('フォーカスを失わない', await focused(a) !== 'BODY', true);
    await button(a, '1').click(); await a.fill('#split-lines', '同じ'); await a.waitForTimeout(600); await settle(b);
    await button(b, '1').click(); eq('別のタブで入力中の下書きを復元する', await b.inputValue('#split-lines'), '同じ');
    await submit(a); await settle(b);
    eq('復元しただけの画面は、別のタブで分割すると閉じ、二重に作らない', [await isOpen(b), await titles(b)], [false, ['1', '2', '3', '同じ']]);
    await button(b, '1').click(); eq('閉じた後も開き直せ、空になっている', await b.inputValue('#split-lines'), '');
  });

  await run(`旧版 ${OLDEST} との同時使用`, async (ctx) => {
    const V = oldVersion(OLDEST); const c = await ctx(); let o = await at(c, V); await load(o, [mk('s', SRC)]); await settle(o); const n = await at(c, FILE);
    await split(n, '元', 'あ\nい'); await button(n, '元').click(); await n.fill('#split-lines', '下書き'); await n.keyboard.press('Escape'); await settle(o);
    eq('旧版のタブにも現れる', await titles(o), ['あ', 'い', '元']);
    await setDone(row(o, 'あ'), true); await settle(o); const want = (await dump(n)).todos; await shut(n); await shut(o);
    o = await at(c, V); eq('旧版で開き直しても同じ', (await dump(o)).todos, want); await setDone(row(o, 'い'), true); await settle(o); await shut(o);
    const q = await at(c, FILE); await button(q, '元').click();
    eq('旧版で変更した後も、TODO と分割の下書きが残る', [await titles(q), await q.inputValue('#split-lines')], [['あ', 'い', '元'], '下書き']);
  });

  for (const colorScheme of ['light', 'dark']) await run(`表示 ${colorScheme}`, async (ctx) => {
    for (const [w, h] of [[360, 640], [360, 300], [1000, 700]]) {
      const tag = `${w}x${h}`; const p = await at(await ctx({ viewport: { width: w, height: h }, colorScheme }), FILE);
      const LONG = 'x'.repeat(300); await load(p, [mk('s', { ...SRC, title: LONG }), mk('t')]);
      const g = await p.evaluate(() => {
        const lum = (v) => { const [x, y, z] = v.match(/[\d.]+/g).map((n) => { n /= 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * x + 0.7152 * y + 0.0722 * z; };
        const cr = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        const s = document.querySelector('button.split'), r = s.getBoundingClientRect(), box = s.closest('.item').getBoundingClientRect(), del = s.parentElement.querySelector('.delete').getBoundingClientRect(), cs = getComputedStyle(s);
        return { name: s.title, svg: s.querySelectorAll('svg[aria-hidden=true]').length, size: Math.min(r.width, r.height) >= 24, gap: del.left - r.right >= 12, inside: r.left >= box.left && del.right <= box.right, contrast: cr(lum(cs.color), lum(cs.backgroundColor)) >= 4.5 };
      });
      eq(`${tag}: ボタンは「分割」の名前が付いたアイコンで、24px 以上、「削除」と 12px 以上離れ、行に収まり、4.5:1 以上`, g, { name: '分割', svg: 1, size: true, gap: true, inside: true, contrast: true });
      eq(`${tag}: 一覧が横にはみ出さない`, await overflow(p) <= 0, true);
      await p.locator('button.split').first().click(); await p.fill('#split-lines', 'y'.repeat(400));
      const d = await p.evaluate(() => { const e = document.querySelector('#split-dialog'), r = e.getBoundingClientRect(); return [e.scrollWidth <= e.clientWidth, r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, document.querySelector('#split-title').getBoundingClientRect().height < 90]; });
      eq(`${tag}: 長いタイトルでも入力画面がはみ出さず、元のタイトルは3行まで`, d, [true, true, true]);
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/dialog-${w}x${h}-${colorScheme}.png` });
      await submit(p); eq(`${tag}: 入力画面のボタンがスクロールで届き、分割できる`, [(await titles(p)).length, await overflow(p) <= 0], [3, true]);
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/list-${w}x${h}-${colorScheme}.png`, fullPage: true });
    }
  });

  finish();
});
