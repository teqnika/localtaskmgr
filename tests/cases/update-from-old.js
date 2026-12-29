// 旧版からの更新、自動書き出し、下書き、画面下の通知。`--from 1.1.0` で更新元を選ぶ(既定は 1.0)
const fs = require('fs');
const { FILE, VERSION, oldVersion, setFrom, main } = require('../lib/support');
const { mk, pack, byId, start } = require('../lib/harness');
const KEY = 'local-todo:data';

main(async () => {
  const { eq, install, BLANK, context, open, reload, shut, settle, idb, dump, titles, row, setDone, btn, add, edit, pick, manage, cat, addCat, editCat, delCat, tagsOf, importText, notice, breaker, deaf, slowDb, holdDb, run, dialogs, finish, openAdd, closeAdd, inAdd, fillAdd, openEdit } = await start();

  const at = process.argv.indexOf('--from'); const from = at < 0 ? '1.0' : process.argv[at + 1]; setFrom(from);
  const OLD = oldVersion(from);
  // 公開前の最初の版(カテゴリなし)が保存した localStorage の内容
  const FIRST = require('../fixtures/first-version-storage.json');
  // text は書き終わるのを待つ Promise。負荷が高いと、書き出しの開始を知ってから内容を読めるまでに時間がかかる
  const saved = async (c) => { const r = []; c.on('page', (p) => p.on('download', (d) => { const e = { name: d.suggestedFilename(), page: p }; r.push(e); e.text = d.path().then((f) => fs.readFileSync(f, 'utf8')).catch(() => ''); })); return r; };
  // 更新番号付きの書き出し(1.3.0 より後)に増えた更新番号などは除き、比べる項目だけを取り出す
  const only = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
  const body = (text) => { const v = JSON.parse(text); return [byId(v.todos.map((t) => only(t, ['id', 'title', 'due', 'priority', 'memo', 'done', 'createdAt', 'status', 'categories']))), v.categories.map((c) => only(c, ['id', 'name', 'color']))]; };
  const state = async (p) => { const d = await dump(p); return [d.todos, d.categories]; };
  const form = (p, t) => p.locator(`#list > li form[aria-label="編集: ${t}"]`), cform = (p, n) => p.locator(`#category-list form[aria-label="カテゴリを編集: ${n}"]`);
  const picked = (f) => f.locator('label.option:has(input:checked)').allTextContents();
  const lsAll = (p) => p.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  const upButton = (p) => p.locator('#notices button', { hasText: '更新前のデータを書き出す' });
  // 1.0 を画面から操作して、いろいろな状態を作る
  const make10 = async (c) => {
    install(OLD); let p = await open(c); for (const n of ['仕事', '家', '急ぎ', '廃止']) await addCat(p, n);
    await editCat(p, '仕事', { color: 'olive' }); await editCat(p, '家', { name: '自宅', color: 'pink' });
    await fillAdd(p, '#add-due', '2027-03-04'); await inAdd(p, () => p.selectOption('#add-priority', 'high')); await add(p, 'A', ['仕事', '急ぎ']); await add(p, 'B', ['自宅', '廃止']); await add(p, 'C'); await add(p, '消す', ['仕事']); await add(p, '戻す', ['急ぎ']);
    await edit(p, 'A', (f) => f.locator('textarea').fill('メモ\n2行 <b>')); await setDone(row(p, 'B'), true); await settle(p);
    const stale = { ls: await lsAll(p) }; await shut(p); stale.doc = (await idb(c, {})).doc; p = await open(c);
    await btn(row(p, '消す'), '削除').click(); await delCat(p, '廃止'); await btn(row(p, '戻す'), '削除').click(); await p.click('#undo-button');
    await p.selectOption('#sort', 'due'); await p.selectOption('#category-filter', { label: '急ぎ' }); await p.locator('input[name=filter][value=open]').check({ force: true });
    await fillAdd(p, '#add-title', '追加途中'); await fillAdd(p, '#add-due', '2027-05-06'); await inAdd(p, () => pick(p.locator('#add-categories'), '自宅', true));
    await openEdit(btn(row(p, 'A'), '編集')); await form(p, 'A').locator('textarea').fill('編集途中'); await pick(form(p, 'A'), '自宅', true); await pick(form(p, 'A'), '仕事', false); await p.waitForTimeout(600);
    const before = await state(p), ls = await lsAll(p); await shut(p); return { before, ls, stale };
  };
  const look = async (p) => [await state(p), await p.inputValue('#sort'), await p.locator('#category-filter option:checked').textContent(), await p.locator('input[name=filter]:checked').getAttribute('value'), await p.inputValue('#add-title'), await p.inputValue('#add-due'), await picked(p.locator('#add-categories')), await form(p, 'A').locator('textarea').inputValue().catch(() => null), await picked(form(p, 'A')).catch(() => null)];
  const expected = (before) => [before, 'due', '急ぎ', 'open', '追加途中', '2027-05-06', ['自宅'], '編集途中', ['自宅', '急ぎ']];

  await run(`${from} からの更新`, async (ctx) => {
    for (const loss of ['なし', 'localStorage 消去', 'IndexedDB 消去', 'localStorage が削除前', 'IndexedDB が削除前']) {
      const c = await ctx(); const got = await saved(c); const { before, ls: now, stale } = await make10(c);
      if (loss === 'なし') eq(`前提: ${from} のデータ`, [before[0].map((t) => t.title).sort(), before[1].map((x) => `${x.name}:${x.color}`).slice(0, 2), before[1].length], [['A', 'B', 'C', '戻す'], ['仕事:olive', '自宅:pink'], 3]);
      let ls = now; if (loss === 'localStorage 消去') ls = {}; if (loss === 'localStorage が削除前') ls = stale.ls; if (loss === 'IndexedDB 消去') await idb(c, null);
      if (loss === 'IndexedDB が削除前') { await idb(c, null); await idb(c, { doc: stale.doc }); }
      install(FILE); let p = await open(c, { ls }); await settle(p); eq(`引き継ぎ・復活なし: ${loss}`, await look(p), expected(before));
      eq(`書き出しは1回で更新前の内容: ${loss}`, [got.length, got[0] && body(await got[0].text)], [1, before]);
      await shut(p); p = await open(c); await settle(p); eq(`もう一度開いても同じで、書き出しなし: ${loss}`, [await look(p), got.length], [expected(before), 1]);
      if (loss === 'なし') { await btn(form(p, 'A'), '保存').click(); await inAdd(p, () => p.click('#add-form button[type=submit]')); await shut(p); p = await open(c); const d = await dump(p); eq('引き継いだ下書きの確定と消去', [tagsOf(d).A, tagsOf(d)['追加途中'], d.todos.find((t) => t.title === 'A').memo, await p.inputValue('#add-title'), await p.locator('#list form').count()], [['自宅', '急ぎ'], ['自宅'], '編集途中', '', 0]); }
    }
    const act = { カテゴリ削除: (p) => delCat(p, 'カテゴリ'), カテゴリ削除を元に戻す: async (p) => { await delCat(p, 'カテゴリ'); await p.click('#undo-button'); }, TODO削除: (p) => btn(row(p, 'T-1'), '削除').click(), TODO削除を元に戻す: async (p) => { await btn(row(p, 'T-1'), '削除').click(); await p.click('#undo-button'); } };
    const want = { カテゴリ削除: [['T-1', 'T-2'], []], カテゴリ削除を元に戻す: [['T-1', 'T-2'], ['カテゴリ']], TODO削除: [['T-2'], ['カテゴリ']], TODO削除を元に戻す: [['T-1', 'T-2'], ['カテゴリ']] };
    const names = async (p) => { const [t, k] = await state(p); return [t.map((x) => x.title), k.map((x) => x.name)]; };
    for (const n of Object.keys(act)) for (const wait of [0, 400]) for (const loss of ['なし', 'localStorage 消去', 'localStorage が削除前']) {
      const c = await ctx(); const got = await saved(c); install(OLD); let p = await open(c); await importText(p, pack([mk('1'), mk('2')], [{ id: '1', name: 'カテゴリ', color: 'blue' }])); await settle(p); const pre = await lsAll(p);
      await act[n](p); await p.waitForTimeout(wait); const post = await lsAll(p); await shut(p); install(FILE); p = await open(c, { ls: loss === 'なし' ? post : loss === 'localStorage 消去' ? {} : pre }); await settle(p); const first = await names(p); await shut(p); p = await open(c);
      const b = got[0] && body(await got[0].text); eq(`同じ ID の片方: ${n} / ${wait}ms 後に閉じる / ${loss}`, [first, await names(p), b && [b[0].map((x) => x.title), b[1].map((x) => x.name)], got.length], [want[n], want[n], want[n], 1]);
    }
    { const c = await ctx(); install(OLD); let p = await open(c); await importText(p, pack([mk('1'), mk('2')], [{ id: '1', name: 'カテゴリ', color: 'blue' }])); await delCat(p, 'カテゴリ'); await settle(p); await shut(p); p = await open(c); const lost = await names(p); await shut(p); install(FILE); p = await open(c); eq('1.0 で既に消えた後の更新でも起動し、変わらない', await names(p), lost); console.log(`INFO ${from} で開き直した時点の内容`, JSON.stringify(lost)); }
    { const c = await ctx(); const got = await saved(c); install(OLD); const o = await open(c); await addCat(o, 'K'); await add(o, 'X', ['K']); await add(o, 'Y', ['K']); await settle(o); install(FILE); const p = await open(c); await settle(p);
      await btn(row(p, 'X'), '削除').click(); await add(p, 'P11', ['K']); await add(o, 'P10', ['K']); await settle(o); await btn(row(o, 'Y'), '削除').click(); await settle(o); await shut(p); await shut(o); const q = await open(c); eq('1.0 のタブが開いたままの更新', [await titles(q), got.length], [['P10', 'P11'], 1]); }
    { const c = await ctx(); const got = await saved(c); install(FILE); const p = await open(c, { ls: FIRST }); await settle(p); eq('カテゴリのない最初の版からの更新', [await titles(p), await p.inputValue('#add-title'), got.length, got[0] && body(await got[0].text)[0].map((t) => t.title)], [['旧々'], '旧々下書き', 1, ['旧々']]); }
  });

  await run(`同じ ID の両方を ${from} で削除`, async (ctx) => {
    for (const loss of ['なし', 'localStorage 消去', 'localStorage が削除前']) {
      const c = await ctx(); install(OLD); let p = await open(c); await importText(p, pack([mk('1'), mk('2')], [{ id: '1', name: 'カテゴリ', color: 'blue' }])); await settle(p); const pre = await lsAll(p);
      await delCat(p, 'カテゴリ'); await btn(row(p, 'T-1'), '削除').click(); await settle(p); const post = await lsAll(p); await shut(p); install(FILE); p = await open(c, { ls: loss === 'なし' ? post : loss === 'localStorage 消去' ? {} : pre }); await settle(p);
      const d = await dump(p); eq(`両方とも復活しない: ${loss}`, [d.todos.map((t) => t.title), d.categories.map((x) => x.name)], [['T-2'], []]);
    }
  });

  await run('自動書き出し', async (ctx) => {
    const seed10 = async (c) => { install(OLD); const p = await open(c); await addCat(p, 'K'); await add(p, 'X', ['K']); await add(p, 'Y'); await settle(p); const before = await state(p), ls = await lsAll(p); await shut(p); install(FILE); return { before, ls }; };
    { const c = await ctx(), got = await saved(c); install(FILE); let p = await open(c); await settle(p); await reload(p); eq('データなしでは出ない', [got.length, await upButton(p).count()], [0, 0]); await add(p, 'n'); await settle(p); await reload(p); await shut(p); p = await open(c); await settle(p); eq('新規利用で追加した後も出ない', [got.length, await upButton(p).count()], [0, 0]); }
    { const c = await ctx(), got = await saved(c); install(OLD); let p = await open(c); await settle(p); await shut(p); install(FILE); p = await open(c); await settle(p); eq(`${from} を開いただけ(データなし)では出ない`, got.length, 0); }
    { const c = await ctx(), got = await saved(c), { before } = await seed10(c); let p = await open(c); await settle(p); const said = await notice(p);
      eq('通知・ファイル名', [/更新前のデータ/.test(said), new RegExp(`^todo-backup-before-update-${VERSION.replaceAll('.', '\\.')}-\\d{4}-\\d\\d-\\d\\d-\\d{6}\\.json$`).test(got[0]?.name), await p.locator('.notice.info').count()], [true, true, 1]);
      await btn(row(p, 'X'), '削除').click(); await add(p, '更新後'); await delCat(p, 'K'); await upButton(p).click(); await settle(p); eq('変更後の再書き出しも更新前の内容', [got.length, body(await got[1].text), body(await got[0].text)], [2, before, before]);
      const c2 = await ctx(); const q = await open(c2); await importText(q, await got[1].text); await reload(q); eq('その JSON から別環境で復元', await state(q), before);
      await importText(p, await got[0].text); await reload(p); const [t, k] = await state(p); eq('変更後の同じ環境では、削除したものは戻らない', [t.filter((x) => x.title !== '更新後').map((x) => x.title), k], [['Y'], []]); await settle(p); eq('以後の再読み込みで繰り返さない', got.length, 2); }
    { let bad = []; for (let i = 0; i < 12; i++) { const c = await ctx(), got = await saved(c), { before } = await seed10(c); const ps = await Promise.all(Array.from({ length: 4 }, () => open(c))); await settle(ps[0]); for (const p of ps) await reload(p); await settle(ps[0]); if (got.length !== 1 || JSON.stringify(body(await got[0].text)) !== JSON.stringify(before)) bad.push(got.length); await c.close(); } eq('4タブ同時起動+再読み込み 12回とも1回だけ', bad, []); }
    { let bad = []; for (let i = 0; i < 8; i++) { const c = await ctx(), got = await saved(c), { ls } = await seed10(c); await idb(c, null); { const q = await c.newPage(); await q.goto(BLANK); await q.evaluate((e) => { localStorage.clear(); for (const [k, v] of Object.entries(e)) localStorage.setItem(k, v); }, ls); await q.close(); } const ps = await Promise.all(Array.from({ length: 4 }, () => open(c, { init: breaker, arg: 'db' }))); await settle(ps[0]); if (got.length !== 1) bad.push(got.length); await c.close(); } console.log('INFO IndexedDB 不可のまま4タブ同時起動、1回でなかった回の書き出し数', JSON.stringify(bad), '/ 8回中'); }
    for (const [down, label] of [['ls', 'IndexedDB だけ使える'], ['db', 'localStorage だけ使える']]) {
      const c = await ctx(), got = await saved(c), { before, ls } = await seed10(c); if (down === 'db') await idb(c, null); let p = await open(c, { ls: down === 'db' ? ls : {}, init: breaker, arg: down }); await settle(p); const first = [await state(p), got.length, got[0] && body(await got[0].text)];
      for (let i = 0; i < 3; i++) { const keep = down === 'db' ? await lsAll(p) : {}; await shut(p); p = await open(c, { ls: keep, init: breaker, arg: down }); await settle(p); } eq(`${label}: 1回だけ・3回開き直しても繰り返さない`, [...first, got.length, await titles(p)], [before, 1, before, 1, ['X', 'Y']]);
      await shut(p); p = await open(c, { ls: down === 'db' ? await (async () => { const q = await c.newPage(); await q.goto(BLANK); const v = await lsAll(q); await q.close(); return v; })() : {} }); await settle(p); console.log(`INFO ${label}→両方使えるように戻した後の書き出し数 ${got.length}`);
    }
    { const c = await ctx(), got = await saved(c), { before } = await seed10(c); let p = await open(c); await settle(p); await shut(p); p = await open(c, { ls: {} }); await settle(p); const a = got.length; const ls = await lsAll(p); await shut(p); await idb(c, null); p = await open(c, { ls }); await settle(p); eq('更新後に片方の保存先を消しても繰り返さない', [a, got.length, await state(p)], [1, 1, before]); }
    { const c = await ctx(), got = await saved(c), { ls } = await seed10(c); await idb(c, null); const p = await open(c, { ls, init: () => { IDBFactory.prototype.open = () => { throw new Error('x'); }; Storage.prototype.setItem = () => { throw new Error('q'); }; } }); await settle(p); const n = got.length; await upButton(p).click(); await settle(p); eq('済みを記録できないときは自動では出さず、ボタンで出せる', [n, got.length], [0, 1]); }
    for (const [label, init] of [['Blob URL 作成が例外', () => { URL.createObjectURL = () => { throw new Error('x'); }; }], ['click が例外', () => { HTMLAnchorElement.prototype.click = () => { throw new Error('x'); }; }]]) {
      const c = await ctx(), { before } = await seed10(c); let p = await open(c, { init }); const t = await titles(p); await upButton(p).click(); const msg = await p.textContent('#message'); await add(p, 'Z'); await settle(p); await shut(p); p = await open(c); eq(`ダウンロード失敗でも使える: ${label}`, [t, msg.includes('書き出せませんでした'), await titles(p)], [before[0].map((x) => x.title).sort(), true, ['X', 'Y', 'Z']]); }
    { const c = await ctx({ acceptDownloads: false }); await seed10(c); let p = await open(c); await add(p, 'Z'); await settle(p); await shut(p); p = await open(c); eq('ブラウザがダウンロードを拒否しても使える', await titles(p), ['X', 'Y', 'Z']); }
    { const c = await ctx(), got = await saved(c), { before } = await seed10(c); const p = await open(c, { ls: { [KEY]: '{壊れ' } }); await settle(p); eq('localStorage が壊れていても更新前の内容を書き出す', [got.length, got[0] && body(await got[0].text), await state(p)], [1, before, before]); }
  });

  await run('遅い IndexedDB と自動書き出し', async (ctx) => {
    const seed = async (c, titlesToAdd) => { install(OLD); const p = await open(c); for (const t of titlesToAdd) await add(p, t); await settle(p); const r = { ls: await lsAll(p), before: await state(p) }; await shut(p); install(FILE); return r; };
    const names = async (e) => e && body(await e.text)[0].map((t) => t.title).sort();
    { const c = await ctx(), got = await saved(c), { before } = await seed(c, ['X']); await c.addInitScript(deaf, true); await c.addInitScript(slowDb, 5500); await c.addInitScript(holdDb, true);
      const p = await open(c); await p.waitForFunction(() => window.__held); await add(p, '更新後'); const n = got.length; await reload(p); await settle(p); await reload(p); await settle(p);
      eq('更新確認の途中で変更して再読み込みしても、更新前の内容を1回だけ書き出す', [n, got.length, got[0] && body(await got[0].text), await titles(p)], [0, 1, before, ['X', '更新後'].sort()]); }
    for (const same of [false, true]) { const c = await ctx(), got = await saved(c), { ls } = await seed(c, ['X']); if (!same) { install(OLD); const p = await open(c, { ls }); await add(p, 'Y'); await settle(p); await shut(p); install(FILE); }
      let p = await open(c, { ls, init: slowDb, arg: 6000 }); await settle(p); const n = [got.length, await names(got[0])]; await add(p, '更新後'); await p.waitForTimeout(2500); await shut(p); p = await open(c); await settle(p);
      eq(`localStorage だけで書き出した後に IndexedDB が開く: ${same ? '同じ内容なら繰り返さない' : '新しい内容があれば書き出し直す'}`, [...n, got.length, await names(got[1]), await titles(p)], [1, ['X'], same ? 1 : 2, same ? undefined : ['X', 'Y'], (same ? ['X', '更新後'] : ['X', 'Y', '更新後']).sort()]); }
    // file:// では localStorage 全体が空に見えることがあるので、データが見えたタブがある回だけを数える
    { const bad = []; let seen = 0; for (let i = 0; i < 8; i++) { const c = await ctx(), got = await saved(c), { ls } = await seed(c, ['X']); await idb(c, null); { const q = await c.newPage(); await q.goto(BLANK); await q.evaluate((e) => { localStorage.clear(); for (const [k, v] of Object.entries(e)) localStorage.setItem(k, v); }, ls); await q.close(); }
      const ps = await Promise.all(Array.from({ length: 3 }, () => open(c, { init: breaker, arg: 'db' }))); await settle(ps[0]); const any = (await Promise.all(ps.map(titles))).some((t) => t.length); if (any) seen++; if (got.length !== (any ? 1 : 0)) bad.push(got.length); await c.close(); }
      eq('IndexedDB を使えないまま3タブを同時に開いても1回だけ', [bad, seen > 0], [[], true]); }
  });

  await run('カテゴリ管理の下書き', async (ctx) => {
    install(FILE); const c = await ctx(); let p = await open(c); for (const n of ['甲', '乙', '丙']) await addCat(p, n); const base = await state(p); const cycle = async (o) => { await shut(p); p = await open(c, o); };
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
    install(FILE); for (const [down, label] of [['ls db', '両方'], ['ls', 'localStorage'], ['db', 'IndexedDB']]) for (const vp of [{ width: 360, height: 740 }, { width: 1000, height: 700 }]) for (const target of ['追加', 'カテゴリを追加']) {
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
    install(FILE); for (const [label, start] of [['利用中に故障', ''], ['起動時から故障', 'ls db']]) for (const wait of [0, 100]) { let lost = 0, asked = 0; const N = 30;
      for (let i = 0; i < N; i++) { const c = await context(); let p = await open(c, { init: breaker, arg: start }); if (!start) { await add(p, '前'); await settle(p); await p.evaluate(() => { window.__down = 'ls db'; }); } await add(p, '最後'); await settle(p); const m = dialogs.length; await p.evaluate(() => { window.__down = 'ls'; }); if (wait) await p.waitForTimeout(wait); await shut(p); asked += dialogs.length - m; p = await open(c); if (!(await titles(p)).includes('最後')) lost++; await c.close(); }
      console.log(`INFO ${label}・復旧 ${wait}ms 後に閉じる: 消失 ${lost}/${N}、確認 ${asked}回`); if (!start) eq(`${label}・IndexedDB だけ復旧 ${wait}ms 後に閉じる ${N}回の消失`, lost, 0); }
    { const c = await ctx(); let p = await open(c, { init: breaker, arg: '' }); await p.evaluate(() => { window.__down = 'ls db'; }); await add(p, '自動再試行'); await settle(p); await p.evaluate(() => { window.__down = 'ls'; }); await p.waitForTimeout(2600); const n = await notice(p), m = dialogs.length; await shut(p); p = await open(c); eq('操作しなくても再試行で保存され、通知と確認が消える', [n.includes('保存できません'), dialogs.length - m, await titles(p)], [false, 0, ['自動再試行']]); }
  });

  await run('画面下の通知', async (ctx) => {
    for (const vp of [{ width: 360, height: 740 }, { width: 1000, height: 700 }, { width: 360, height: 560 }]) for (const what of ['更新+元に戻す', '片方失敗+元に戻す', '更新+両方失敗+元に戻す', '更新+壊れ+両方失敗+読み込み失敗+元に戻す']) {
      const c = await ctx({ viewport: vp }); install(OLD); let p = await open(c); for (const n of ['X', 'Y', 'Z']) await add(p, n); await settle(p); const ls = await lsAll(p); await shut(p); install(FILE);
      if (!what.includes('更新')) { p = await open(c); await settle(p); await shut(p); }
      p = await open(c, { ls: what.includes('壊れ') ? { [KEY]: '{x' } : ls, init: breaker, arg: '' }); await settle(p); if (what.includes('読み込み失敗')) await importText(p, '{'); if (what.includes('失敗+元')) await p.evaluate((x) => { window.__down = x; }, what.includes('両方') ? 'ls db' : 'ls');
      const L = `${vp.width}x${vp.height} ${what}`; const target = row(p, 'Y').locator('.view .actions button').last();
      await target.evaluate((e) => e.scrollIntoView({ block: 'nearest' })); let clicked = true; try { await target.click({ timeout: 3000 }); } catch { clicked = false; } await settle(p); if (!clicked) await target.evaluate((e) => e.click()); await settle(p);
      const m = await p.evaluate(() => { const d = document.querySelector('#dock'), rects = [...d.querySelectorAll('.notice,.store-notice,.undo')].filter((e) => e.offsetParent !== null || e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(), box = e.closest('.dock-notices')?.getBoundingClientRect(); return box ? { top: Math.max(r.top, box.top), bottom: Math.min(r.bottom, box.bottom) } : { top: r.top, bottom: r.bottom }; }).filter((r) => r.bottom > r.top); const top = (e) => { const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return h === e || e.contains(h); };
        const overlap = rects.some((a, i) => rects.some((b, j) => i < j && a.top < b.bottom - .5 && b.top < a.bottom - .5)); const undoShown = top(document.querySelector('#undo-button')); return { n: rects.length, overlap, undoShown, dock: Math.round(d.getBoundingClientRect().height), scrolls: d.scrollHeight > d.clientHeight + 1, x: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
      console.log(`INFO ${L}: ${JSON.stringify(m)}`); eq(`${L}: 重なりなし・横はみ出しなし・一覧の削除を押せる`, [m.overlap, m.x, clicked], [false, 0, true]); eq(`${L}: 通知欄をスクロールしなくても「元に戻す」が見える`, m.undoShown, true);
      const reach = await p.evaluate(async () => { const bad = []; for (const s of ['#add-open', '#clear-done', '#export', '#import', '#list li:last-child .actions button:last-child']) { const e = document.querySelector(s); e.scrollIntoView({ block: 'nearest' }); await new Promise((r) => requestAnimationFrame(r)); const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (!(h === e || e.contains(h))) bad.push(s); } return bad; }); eq(`${L}: 本文の操作がスクロールで届く`, reach, []);
      if (what.includes('更新')) { const g = await saved(c); const [d] = await Promise.all([p.waitForEvent('download', { timeout: 4000 }).catch(() => null), upButton(p).click()]); eq(`${L}: 書き出しボタンを押せる`, !!d, true); }
      await p.click('#undo-button'); eq(`${L}: 元に戻すを押せる`, await titles(p), ['X', 'Y', 'Z']); let k = 0; while (await p.locator('#dock button:visible', { hasText: '閉じる' }).count() && k++ < 8) await p.locator('#dock button:visible', { hasText: '閉じる' }).first().click(); eq(`${L}: すべて閉じられ、余白も戻る`, await p.evaluate(() => [document.querySelector('#dock').offsetHeight <= 12, [...document.querySelectorAll('#dock button')].filter((b) => b.getClientRects().length).length]), [true, 0]);
    }
  });

  finish();
});
