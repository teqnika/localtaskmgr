// カテゴリ管理の下書き、保存に失敗したときの通知と長押し、保存先の故障からの復旧。旧版を使わないため、update-from-old と分けて1回だけ動かす
const { main } = require('../lib/support');
const { start } = require('../lib/harness');

main(async () => {
  const { eq, context, open, shut, settle, dump, titles, btn, add, manage, cat, addCat, delCat, notice, breaker, run, dialogs, finish, openAdd, closeAdd, openEdit } = await start();
  const state = async (p) => { const d = await dump(p); return [d.todos, d.categories]; };
  const cform = (p, n) => p.locator(`#category-list form[aria-label="カテゴリを編集: ${n}"]`);

  await run('カテゴリ管理の下書き', async (ctx) => {
    const c = await ctx(); let p = await open(c); for (const n of ['甲', '乙', '丙']) await addCat(p, n); const base = await state(p); const cycle = async (o) => { await shut(p); p = await open(c, o); };
    const start = async (n) => { await manage(p); await openEdit(btn(cat(p, n), '編集')); };
    await p.fill('#category-name', '新規途中'); await start('甲'); await cform(p, '甲').locator('input[type=text]').fill('甲改'); await cform(p, '甲').locator('input[value=pink]').check(); await start('乙'); await cform(p, '乙').locator('input[value=teal]').check(); await start('丙'); await cform(p, '丙').locator('input[type=text]').fill('');
    const see = async () => { const r = [await p.inputValue('#category-name')]; for (const n of ['甲', '乙', '丙']) { const f = cform(p, n); r.push(await f.count() ? [await f.locator('input[type=text]').inputValue(), await f.locator('input:checked').getAttribute('value')] : null); } return r; };
    const colors = base[1].map((x) => x.color), all = ['新規途中', ['甲改', 'pink'], ['乙', 'teal'], ['', colors[2]]];
    await cycle(); eq('新規名と編集3件(名前と色・色だけ・空の名前)を復元', [await see(), await p.locator('#categories').evaluate((d) => d.open)], [all, true]); eq('本体には未反映', await state(p), base);
    await settle(p); await cycle({ ls: {} }); eq('触らず開閉し、控えを消しても復元', await see(), all);
    await p.click('#category-form button'); await btn(cform(p, '甲'), '保存').click(); await btn(cform(p, '乙'), 'キャンセル').click(); await cform(p, '丙').locator('input[type=text]').press('Escape'); await cycle(); 
    eq('追加/保存/キャンセル/Esc の後に復活しない', await see(), ['', null, null, null]); eq('結果', (await state(p))[1].map((x) => x.name), ['甲改', '乙', '丙', '新規途中']); await settle(p); await cycle({ ls: {} }); eq('控えを消しても復活しない', await see(), ['', null, null, null]);
    await manage(p); await p.fill('#category-name', 'x'); await p.waitForTimeout(400); await p.fill('#category-name', ''); await cycle(); eq('空に戻すと復活しない', await p.inputValue('#category-name'), '');
    await manage(p); await p.fill('#category-name', '共有'); await cycle(); const q = await open(c); eq('前提: 2タブで同じ下書き', await q.inputValue('#category-name'), '共有'); await p.click('#category-form button'); await q.waitForFunction(() => document.querySelector('#category-name').value === ''); await shut(q); await cycle(); eq('別タブで追加した下書きは復活しない', [await p.inputValue('#category-name'), (await state(p))[1].length], ['', 5]);
    const r = await open(c); await start('乙'); await cform(p, '乙').locator('input[type=text]').fill('消える'); await p.waitForTimeout(400); await delCat(r, '乙'); await settle(p); await shut(r); await cycle(); eq('編集中に別タブで削除されたら、下書きは破棄', [await p.locator('#category-list form').count(), (await state(p))[1].some((x) => x.name === '乙')], [0, false]);
    let lost = 0; for (let i = 0; i < 40; i++) { await manage(p); await p.fill('#category-name', 'n' + i); if (!await cform(p, '丙').count()) await start('丙'); await cform(p, '丙').locator('input[type=text]').fill('e' + i); await cycle(); if (await p.inputValue('#category-name') !== 'n' + i || await cform(p, '丙').locator('input[type=text]').inputValue().catch(() => '') !== 'e' + i) lost++; } eq('入力直後に閉じる 40回の消失', lost, 0);
  });

  await run('保存失敗の通知と長押し', async (ctx) => {
    for (const [down, label] of [['ls db', '両方'], ['ls', 'localStorage'], ['db', 'IndexedDB']]) for (const vp of [{ width: 360, height: 740 }, { width: 1000, height: 700 }]) for (const target of ['追加', 'カテゴリを追加']) {
      const c = await ctx({ viewport: vp }); const p = await open(c, { init: breaker, arg: '' }); await manage(p); const add1 = target === '追加'; const b = p.locator(add1 ? '#add-form button[type=submit]' : '#category-form button'); const input = add1 ? '#add-title' : '#category-name';
      const warned = () => p.evaluate(() => [...document.querySelectorAll('#notices .notice')].some((n) => n.textContent.includes('変更を保存できませんでした')) || !document.querySelector('#store-notice').hidden);
      let shown = 0, ok = 0; const failed = [], early = [], after = [];
      // 位置を測ってから押すまでの間に通知が出ると、ボタンが覆われて押せない。負荷で遅れても順番が変わらないよう、
      // 通知のない状態で押し、押したまま入力して保存を失敗させる
      for (let i = 0; i < 4; i++) {
        // 追加の入力欄はモーダルの中にあり、押すと閉じる。本文が動かないことは「TODO を追加」ボタンの位置で見る
        const ref = p.locator('#add-open'); const r0 = await ref.boundingBox(); if (add1) await openAdd(p);
        await p.evaluate(() => { window.__down = ''; }); await p.fill(input, 'p' + i);
        await p.waitForFunction(([key, text]) => { const v = JSON.parse(localStorage.getItem('local-todo:data')).cells[key]?.v; return (v?.title ?? v?.name) === text && !document.querySelector('#notices .notice') && !document.querySelector('#store-status').textContent; }, [add1 ? 'draft:add' : 'draft:category:add', 'p' + i]);
        await b.scrollIntoViewIfNeeded(); const x = await b.boundingBox(); await p.mouse.move(x.x + x.width / 2, x.y + x.height / 2); await p.mouse.down();
        await p.evaluate((d) => {
          window.__down = d; window.__failed = false; const [proto, name] = d.includes('ls') ? [Storage.prototype, 'setItem'] : [IDBDatabase.prototype, 'transaction'], real = proto[name];
          proto[name] = function (...a) { try { return real.apply(this, a); } catch (e) { window.__failed = true; throw e; } };
        }, down);
        await p.fill(input, 'P' + i); await p.evaluate(() => new Promise((r) => setTimeout(r, 400)));   // 下書きの保存(入力の300ms後)より必ず後
        failed.push(await p.evaluate(() => window.__failed)); early.push(await warned()); const during = await b.boundingBox(); await p.mouse.up(); await settle(p); after.push(await warned());
        await closeAdd(p); const r1 = await ref.boundingBox(); if (add1 && (during.y !== x.y || r1.y !== r0.y)) shown++; const names = add1 ? await titles(p) : (await dump(p)).categories.map((k) => k.name); if (names.includes('P' + i)) ok++;
        for (const n of await p.locator('#dock button:visible', { hasText: '閉じる' }).all()) await n.click().catch(() => {});
      }
      const L = `${label}の失敗・${vp.width}px・「${target}」長押し 4回`; eq(L, [ok, shown], [4, 0]);
      eq(`${L}: 押している間に保存が失敗し、通知は離した後に出る`, [failed, early, after], [Array(4).fill(true), Array(4).fill(false), Array(4).fill(true)]);
    }
    // 開くボタンのクリックで予約された押下の解除(setTimeout)が、すぐ後の押下を解除しないよう、n キーで開く
    { const c = await ctx(); const p = await open(c, { init: breaker, arg: '' }); await p.keyboard.press('n'); await p.evaluate(() => { window.__down = 'ls db'; }); await p.mouse.move(5, 5); await p.mouse.down(); await p.fill('#add-title', 'x'); await p.waitForTimeout(500); const held = (await notice(p)) === ''; await p.mouse.up(); await settle(p); eq('押している間は保留し、離すと通知', [held, (await notice(p)).includes('保存できません')], [true, true]); }
  });

  await run('故障からの復旧', async (ctx) => {
    for (const [label, start] of [['利用中に故障', ''], ['起動時から故障', 'ls db']]) for (const wait of [0, 100]) { let lost = 0, asked = 0, silent = 0; const N = start ? 5 : 30;
      for (let i = 0; i < N; i++) { const c = await context(); let p = await open(c, { init: breaker, arg: start }); if (!start) { await add(p, '前'); await settle(p); await p.evaluate(() => { window.__down = 'ls db'; }); } await add(p, '最後'); await settle(p); const m = dialogs.length; await p.evaluate(() => { window.__down = 'ls'; }); if (wait) await p.waitForTimeout(wait); await shut(p); const warned = dialogs.length - m; asked += warned; p = await open(c); if (!(await titles(p)).includes('最後')) { lost++; if (!warned) silent++; } await c.close(); }
      console.log(`INFO ${label}・復旧 ${wait}ms 後に閉じる: 消失 ${lost}/${N}、確認 ${asked}回`); if (!start) eq(`${label}・IndexedDB だけ復旧 ${wait}ms 後に閉じる ${N}回の消失`, lost, 0); else eq(`${label}・IndexedDB だけ復旧 ${wait}ms 後に閉じる ${N}回で、確認画面を出さずに失われた回`, silent, 0); }
    { const c = await ctx(); let p = await open(c, { init: breaker, arg: '' }); await p.evaluate(() => { window.__down = 'ls db'; }); await add(p, '自動再試行'); await settle(p); await p.evaluate(() => { window.__down = 'ls'; }); await p.waitForTimeout(2600); const n = await notice(p), m = dialogs.length; await shut(p); p = await open(c); eq('操作しなくても再試行で保存され、通知と確認が消える', [n.includes('保存できません'), dialogs.length - m, await titles(p)], [false, 0, ['自動再試行']]); }
  });

  finish();
});
