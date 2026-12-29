// 基本操作、カテゴリ、下書き、複数のタブ、JSON、大量のデータ、保存先の消失・故障・繰り返しの開き直し
const fs = require('fs'), path = require('path');
const { TMP, chromium, main } = require('../lib/support');
const { mk, old, pack, byId, start } = require('../lib/harness');
const KEY = 'local-todo:data', CYCLES = 40;

main(async () => {
  const { eq, APP, BLANK, watch, context, open, reload, shut, settle, idb, dump, titles, row, setDone, btn, add, edit, pick, manage, cat, addCat, editCat, delCat, catState, tagsOf, importText, overflow, notice, breaker, deaf, slowDb, holdDb, run, dialogs, finish, openAdd, closeAdd, inAdd, fillAdd, openEdit } = await start();

  await run('基本操作', async (ctx) => {
    const c = await ctx(); let p = await open(c);
    await fillAdd(p, '#add-due', '2028-02-29'); await inAdd(p, () => p.selectOption('#add-priority', 'high')); await add(p, '  牛乳 '); await add(p, 'B'); await add(p, 'C'); await add(p, ' \u3000');
    await reload(p); let d = await dump(p);
    eq('追加と保持・空白拒否', [d.todos.length, d.todos.filter((t) => t.title === '牛乳').map((t) => [t.due, t.priority, t.done])], [3, [['2028-02-29', 'high', false]]]);
    await edit(p, '牛乳', async (f) => { await f.locator('input[type=text]').fill('豆乳'); await f.locator('input[type=date]').fill(''); await f.locator('select').selectOption('low'); await f.locator('textarea').fill('1\n2'); });
    await setDone(row(p, 'B'), true); await reload(p); d = await dump(p); const t = d.todos.find((x) => x.title === '豆乳');
    eq('編集と完了の保持', [t.due, t.priority, t.memo, d.todos.find((x) => x.title === 'B').done], ['', 'low', '1\n2', true]);
    await setDone(row(p, 'B'), false); await reload(p); eq('完了解除の保持', (await dump(p)).todos.some((x) => x.done), false);
    const before = (await dump(p)).todos; await btn(row(p, 'C'), '削除').click(); await reload(p); eq('削除の保持', await titles(p), ['B', '豆乳']);
    await btn(row(p, 'B'), '削除').click(); await p.click('#undo-button'); await reload(p); eq('元に戻す・全項目一致', (await dump(p)).todos, before.filter((x) => x.title !== 'C'));
    for (const x of ['B', '豆乳']) await setDone(row(p, x), true); const all = (await dump(p)).todos;
    await p.click('#clear-done'); await p.click('#undo-button'); await reload(p); eq('一括削除を元に戻す', (await dump(p)).todos, all);
    await p.click('#clear-done'); await reload(p); eq('一括削除の保持', await titles(p), []);
  });

  await run('カテゴリ', async (ctx) => {
    const c = await ctx(); let p = await open(c);
    for (const n of ['仕事', '家', '急ぎ']) await addCat(p, n);
    await addCat(p, ' 家 '); eq('重複名を拒否', [(await p.textContent('#category-error')).includes('既に'), catState(await dump(p)).length], [true, 3]);
    await p.fill('#category-name', ' '); await p.click('#category-form button'); eq('空名を拒否', (await p.textContent('#category-error')) !== '', true);
    await add(p, 'X', ['仕事', '急ぎ']); await add(p, 'Y', ['家']); await add(p, 'Z');
    await reload(p); let d = await dump(p); eq('複数設定の保持', tagsOf(d), Object.assign({}, ...d.todos.map((t) => ({ [t.title]: { X: ['仕事', '急ぎ'], Y: ['家'], Z: [] }[t.title] }))));
    eq('既定の色は別々', new Set(d.categories.map((x) => x.color)).size, 3);
    await edit(p, 'Y', async (f) => { await pick(f, '仕事', true); await pick(f, '家', false); await pick(f, '急ぎ', true); }); await reload(p); eq('編集で付け外し', tagsOf(await dump(p)).Y, ['仕事', '急ぎ']);
    const filt = async (l) => { await p.selectOption('#category-filter', { label: l }); return titles(p); };
    eq('絞り込み', [await filt('仕事'), await filt('家'), await filt('カテゴリなし'), await filt('すべて')], [['X', 'Y'], [], ['Z'], ['X', 'Y', 'Z']]);
    await filt('急ぎ'); await editCat(p, '仕事', { name: '業務', color: 'pink' }); await reload(p); d = await dump(p);
    eq('名前・色変更の保持と割り当て維持', [catState(d)[0], tagsOf(d).X, await row(p, 'X').locator('.tag', { hasText: '業務' }).getAttribute('data-color')], ['業務:pink', ['業務', '急ぎ'], 'pink']);
    eq('絞り込みの保持', [await titles(p), await p.locator('#category-filter option:checked').textContent()], [['X', 'Y'], '急ぎ']);
    await manage(p); await openEdit(btn(cat(p, '家'), '編集')); const f = p.locator('#category-list form'); await f.locator('input[type=text]').fill('業務'); await btn(f, '保存').click();
    eq('名前変更で重複を拒否', [(await f.locator('.error').textContent()).includes('既に'), catState(await dump(p))[1].split(':')[0]], [true, '家']); await btn(f, 'キャンセル').click();
    const b4 = await dump(p); await delCat(p, '急ぎ'); d = await dump(p);
    eq('絞り込み中のカテゴリ削除で TODO は残る', [d.todos.length, tagsOf(d).X, (await titles(p)).length], [3, ['業務'], 3]);
    await p.click('#undo-button'); await reload(p); d = await dump(p); eq('カテゴリ削除を元に戻す(割り当て・色・順)', [d.categories, d.todos], [b4.categories, b4.todos]);
    await delCat(p, '急ぎ'); await btn(row(p, 'X'), '削除').click(); await p.click('#undo-button'); await p.click('#undo-button'); await reload(p); d = await dump(p); eq('連続削除を順に元に戻す', [d.categories, d.todos], [b4.categories, b4.todos]);
    await delCat(p, '急ぎ'); await reload(p); eq('カテゴリ削除の保持', (await dump(p)).categories.length, 2);
    for (const scheme of ['light', 'dark']) {
      await p.emulateMedia({ colorScheme: scheme }); await manage(p); await openEdit(btn(cat(p, '業務'), '編集'));
      const colors = await p.locator('#category-list form input[type=radio]').evaluateAll((l) => l.map((i) => { const s = document.createElement('span'); s.className = 'tag'; s.dataset.color = i.value; s.textContent = 'x'; document.querySelector('#list').append(s); const g = getComputedStyle(s); const r = [g.color, g.backgroundColor, g.borderColor].join('|'); s.remove(); return r; }));
      eq(`9色が見た目でも別 (${scheme})`, [colors.length, new Set(colors).size], [9, 9]); await btn(p.locator('#category-list form'), 'キャンセル').click();
    }
  });

  await run('下書き', async (ctx) => {
    const c = await ctx(); let p = await open(c); const n = dialogs.length;
    for (const x of ['甲', '乙']) await addCat(p, x); await add(p, 'a', ['甲']); await add(p, 'b');
    await fillAdd(p, '#add-title', '追加途中'); await fillAdd(p, '#add-due', '2027-01-02'); await inAdd(p, () => p.selectOption('#add-priority', 'low')); await inAdd(p, () => pick(p.locator('#add-categories'), '乙', true));
    const form = (t) => p.locator(`#list > li form[aria-label="編集: ${t}"]`);
    await openEdit(btn(row(p, 'a'), '編集')); await form('a').locator('textarea').fill('途中\n2'); await pick(form('a'), '甲', false); await pick(form('a'), '乙', true);
    await openEdit(btn(row(p, 'b'), '編集')); await form('b').locator('input[type=text]').fill('');
    await shut(p); p = await open(c);
    const picked = (f) => f.locator('label.option:has(input:checked)').allTextContents();
    eq('追加の下書き', [await p.inputValue('#add-title'), await p.inputValue('#add-due'), await p.inputValue('#add-priority'), await picked(p.locator('#add-categories'))], ['追加途中', '2027-01-02', 'low', ['乙']]);
    eq('編集2件の下書き(カテゴリ含む)', [await form('a').locator('textarea').inputValue(), await picked(form('a')), await form('b').locator('input[type=text]').inputValue()], ['途中\n2', ['乙'], '']);
    eq('本体には未反映', tagsOf(await dump(p)), Object.fromEntries((await dump(p)).todos.map((t) => [t.title, t.title === 'a' ? ['甲'] : []])));
    await inAdd(p, () => p.click('#add-form button[type=submit]')); await btn(form('a'), '保存').click(); await btn(form('b'), 'キャンセル').click(); await shut(p); p = await open(c);
    eq('追加/保存/キャンセル後に復活しない', [await p.inputValue('#add-title'), await picked(p.locator('#add-categories')), await p.locator('#list form').count()], ['', [], 0]);
    let d = await dump(p); eq('反映結果', [tagsOf(d).a, tagsOf(d)['追加途中'], d.todos.find((t) => t.title === 'a').memo, tagsOf(d).b], [['乙'], ['乙'], '途中\n2', []]);
    await openEdit(btn(row(p, 'a'), '編集')); await form('a').locator('textarea').fill('x'); await p.waitForTimeout(400); await form('a').locator('textarea').press('Escape'); await shut(p); p = await open(c, { ls: {} });
    eq('Esc 後、控えを消しても復活しない', await p.locator('#list form').count(), 0);
    await fillAdd(p, '#add-title', 'あ'); await p.waitForTimeout(400); await fillAdd(p, '#add-title', ''); await shut(p); p = await open(c); eq('空に戻すと復活しない', await p.inputValue('#add-title'), ''); eq('確認ダイアログなし', dialogs.length, n);
    await manage(p); await p.fill('#category-name', '名前途中'); await shut(p); p = await open(c);
    console.log(`INFO 入力途中の新しいカテゴリ名は閉じると: "${await p.inputValue('#category-name')}"`);
  });

  await run('2タブ', async (ctx) => {
    for (const [label, init, arg] of [['通知あり', undefined], ['通知なし', deaf, false], ['通知なし・localStorage 不可', deaf, true]]) for (const lastA of [true, false]) {
      const c = await ctx(); let s = await open(c); for (const x of ['c1', 'c2', 'c3']) await addCat(s, x); for (const x of ['t1', 't2', 't3', 't4']) await add(s, x, ['c1']); await settle(s); await shut(s);
      const a = await open(c, { init, arg }), b = await open(c, { init, arg });
      await edit(a, 't1', (f) => f.locator('input[type=text]').fill('t1A')); await edit(b, 't2', (f) => f.locator('textarea').fill('memoB'));
      await add(a, 'newA', ['c2']); await add(b, 'newB', ['c3']); await btn(row(a, 't3'), '削除').click();
      await editCat(a, 'c1', { color: 'olive' }); await editCat(b, 'c1', { name: 'c1B' }); await addCat(a, 'catA'); await addCat(b, 'catB'); await delCat(b, 'c2');
      await edit(a, 't4', (f) => pick(f, 'c3', true)); await setDone(row(b, 't4'), true);
      await shut(lastA ? b : a); await shut(lastA ? a : b);
      const check = async (what, o) => { const q = await open(c, o); const d = await dump(q); const g = tagsOf(d);
        eq(`${label} / 最後に閉じるのは${lastA ? 'A' : 'B'} / ${what}`, [Object.keys(g).sort(), catState(d).map((x) => x.split(':')[0]).sort(), catState(d).includes('c1B:olive'), g.newA, g.newB, g.t4, d.todos.find((t) => t.title === 't4').done, d.todos.find((t) => t.title === 't2').memo],
          [['newA', 'newB', 't1A', 't2', 't4'], ['c1B', 'c3', 'catA', 'catB'], true, [], ['c3'], ['c1B', 'c3'], true, 'memoB']); await settle(q); await shut(q); };
      await check('開き直し'); await check('localStorage 消去後', { ls: {} });
    }
    const c = await ctx(); const a = await open(c, { init: deaf, arg: true }), b = await open(c, { init: deaf, arg: true });
    await addCat(a, '同名'); await add(a, 'pa', ['同名']); await addCat(b, '同名'); await add(b, 'pb', ['同名']); await settle(a); await shut(a); await shut(b);
    const q = await open(c); const d = await dump(q); eq('同名カテゴリを同時に作ると1つにまとまる', [d.categories.length, tagsOf(d).pa, tagsOf(d).pb], [1, ['同名'], ['同名']]);
    const live = await open(c); await add(q, 'LIVE', ['同名']); await live.waitForFunction(() => document.querySelector('#list').textContent.includes('LIVE')); eq('開いたタブへ自動反映', (await titles(live)).length, 3);
  });

  await run('削除の復活', async (ctx) => {
    for (const loss of ['なし', 'localStorage 消去', 'IndexedDB 消去', 'localStorage が削除前に戻る', 'IndexedDB が削除前に戻る']) {
      const c = await ctx(); let p = await open(c); for (const x of ['c1', 'c2']) await addCat(p, x); await add(p, 'keep', ['c1', 'c2']); await add(p, 'gone', ['c2']); await settle(p);
      const oldLs = await p.evaluate((k) => localStorage.getItem(k), KEY); await shut(p); const oldDb = (await idb(c, {})).doc; p = await open(c);
      await btn(row(p, 'gone'), '削除').click(); await delCat(p, 'c2'); await settle(p); const newLs = await p.evaluate((k) => localStorage.getItem(k), KEY); await shut(p);
      let ls = { [KEY]: newLs }; if (loss === 'localStorage 消去') ls = {}; if (loss.startsWith('localStorage が')) ls = { [KEY]: oldLs };
      if (loss === 'IndexedDB 消去') await idb(c, null); if (loss.startsWith('IndexedDB が')) await idb(c, { doc: oldDb });
      p = await open(c, { ls }); await reload(p); const d = await dump(p); eq(`削除が復活しない: ${loss}`, tagsOf(d), { keep: ['c1'] }); eq(`カテゴリも復活しない: ${loss}`, d.categories.map((x) => x.name), ['c1']);
    }
  });

  await run('保存失敗', async (ctx) => {
    for (const [down, label] of [['ls', 'localStorage のみ'], ['db', 'IndexedDB のみ'], ['ls db', '両方']]) {
      const c = await ctx(); let p = await open(c, { init: breaker, arg: '' }); await add(p, '前'); await settle(p);
      const n = dialogs.length; await p.evaluate((x) => { window.__down = x; }, down); await add(p, '故障中'); await settle(p); const both = down === 'ls db';
      eq(`${label}: 通知`, [(await notice(p)).includes('変更を保存できませんでした'), (await p.textContent('#store-status')).includes(down === 'ls' ? 'localStorage' : 'IndexedDB')], [both, !both]);
      eq(`${label}: 画面には残る`, await titles(p), ['前', '故障中'].sort());
      if (!both) {
        const ls = await p.evaluate((k) => localStorage.getItem(k), KEY); await shut(p); eq(`${label}: 閉じる確認なし`, dialogs.length - n, 0);
        p = await open(c, { ls: { [KEY]: ls } }); eq(`${label}: 開き直しても残る`, await titles(p), ['前', '故障中'].sort());
      } else {
        await reload(p); eq('両方: 確認あり', dialogs.slice(n), ['beforeunload']); eq('両方: 故障前の保存分は無傷', (await titles(p)).includes('前'), true);
        for (const heal of ['ls', 'db']) {
          await p.evaluate(() => { window.__down = 'ls db'; }); await add(p, '復旧' + heal); await settle(p); const m = dialogs.length;
          await p.evaluate((x) => { window.__down = x; }, heal === 'ls' ? 'db' : 'ls'); await shut(p);
          // IndexedDB への書き込みは非同期で、閉じる時点では成否が分からないため、確認が出ても誤りとしない
          if (heal === 'ls') eq('両方→lsだけ復旧して閉じる: 確認なし', dialogs.length - m, 0); else console.log(`INFO 両方→dbだけ復旧して閉じる: 確認 ${dialogs.length - m}回`);
          const q = await open(c, { init: breaker, arg: '' }); eq(`両方→${heal}だけ復旧: 残る`, (await titles(q)).includes('復旧' + heal), true); p = q;
        }
        await p.evaluate(() => { window.__down = 'ls db'; }); await fillAdd(p, '#add-title', '途中'); await p.waitForTimeout(450); const m = dialogs.length; eq('両方: 下書きの失敗も通知', (await notice(p)).includes('保存できません'), true);
        await reload(p); eq('両方: 下書きの失敗も確認あり', dialogs.length - m, 1);
      }
    }
    for (const [label, down, shift] of [['両方', 'ls db'], ['localStorage のみ', 'ls']]) {
      const c = await ctx(); const p = await open(c, { init: breaker, arg: down }); if (down === 'ls db') await btn(p.locator('#notices'), '閉じる').first().click().catch(() => {});
      await openAdd(p); const b = await p.locator('#add-form button[type=submit]').boundingBox(); await p.mouse.move(b.x + 20, b.y + 20); await p.fill('#add-title', '押下中'); await p.waitForTimeout(200); await p.mouse.down(); await p.waitForTimeout(200);
      const e = await p.locator('#add-form button[type=submit]').boundingBox(); await p.mouse.up(); await closeAdd(p); eq(`押下中に通知が出ても追加される: ${label} (ボタン移動 ${Math.round(e.y - b.y)}px)`, await titles(p), ['押下中']);
    }
    { const c = await ctx(); const p = await open(c); await add(p, '前'); await p.evaluate(() => { let s = 'x'.repeat(1 << 20), i = 0; while (s.length) { try { localStorage.setItem('fill' + i++, s); } catch { s = s.slice(0, s.length >> 1); } } });
      const n = dialogs.length; await add(p, '満杯後'); await settle(p); await shut(p); const q = await open(c); eq('localStorage の実容量超過でも残り、確認なし', [await titles(q), dialogs.length - n], [['前', '満杯後'].sort(), 0]); }
    { const c = await ctx(); const p = await open(c, { init: () => { IDBFactory.prototype.open = () => ({}); } }); await add(p, '応答なし'); eq('IndexedDB が応答しなくても起動・追加', await titles(p), ['応答なし']); }
  });

  await run('壊れたデータ', async (ctx) => {
    const good = pack([mk('g', { categories: ['k'] })], [{ id: 'k', name: 'K', color: 'teal' }]), part = pack([mk('p'), mk('ng', { done: 'yes' })], []);
    const bads = { 構文エラー: '{"version":1,"todos":[', 空文字: '', null: 'null', 版違い: '{"version":2,"todos":[]}', 一部不正: part };
    const kept = async (c, p, raw) => { const l = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('local-todo:corrupt:')).map(([, v]) => v)); const d = Object.entries(await idb(c, {})).filter(([k]) => k.startsWith('local-todo:corrupt:')).map(([, v]) => v); return [...l, ...d].some((x) => JSON.stringify(x) === JSON.stringify(raw)); };
    const test = async (label, ls, doc, want, raws) => {
      const c = await ctx(); if (doc !== undefined) await idb(c, { doc }); let p = await open(c, { ls }); await settle(p);
      const res = [await titles(p), (await notice(p)).includes('壊れて')]; for (const r of raws) res.push(await kept(c, p, r)); await add(p, 'z'); await settle(p); await shut(p); p = await open(c); res.push(await titles(p), (await notice(p)).includes('壊れて'));
      eq(label, res, [want, true, ...raws.map(() => true), [...want, 'z'].sort(), false]);
    };
    for (const [n, bad] of Object.entries(bads)) {
      const w = n === '一部不正' ? ['T-p'] : [];
      await test(`localStorage だけ壊れ: ${n}`, { [KEY]: bad }, good, ['T-g', ...w], [bad]);
      await test(`IndexedDB だけ壊れ: ${n}`, { [KEY]: good }, bad, ['T-g', ...w], [bad]);
      await test(`両方壊れ: ${n}`, { [KEY]: bad }, bad, w, [bad]);
    }
    await test('IndexedDB が文字列でない', { [KEY]: good }, { a: 1 }, ['T-g'], [{ a: 1 }]);
  });

  const evil = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script><svg onload=window.__xss=1>"\'&amp;';
  await run('書き出しと読み込み', async (ctx) => {
    const cats = [{ id: 'k2', name: '二', color: 'pink' }, { id: 'k1', name: '一', color: 'sky' }];
    const all = [mk('a', { title: evil, memo: evil + '\n\t👨‍👩‍👧', due: '2024-02-29', priority: 'high', done: true, createdAt: 1.5, categories: ['k2', 'k1'] }), mk('b', { createdAt: -5, categories: ['k1'] }), mk('c', { memo: '\u2028\u0000', due: '9999-12-31', priority: 'low' })];
    let c = await ctx(), p = await open(c, { ls: { [KEY]: pack(all, cats) } }); let d = await dump(p); eq('前提: 投入内容と一致', [d.todos, d.categories], [all, cats]);
    const [file] = await Promise.all([p.waitForEvent('download'), p.click('#export')]); const text = fs.readFileSync(await file.path(), 'utf8');
    eq('書き出しファイル名', /^todo-backup-\d{4}-\d\d-\d\d\.json$/.test(file.suggestedFilename()), true); await shut(p); await idb(c, null); p = await open(c, { ls: {} }); eq('両方の保存先を消去後は0件', (await dump(p)).todos.length, 0);
    await importText(p, text); await reload(p); d = await dump(p); eq('書き出し→消去→読み込みで完全一致', [d.todos, d.categories], [all, cats]);
    await importText(p, '\uFEFF' + text); d = await dump(p); eq('再読み込みで増えない(BOM 付き)', [d.todos, d.categories], [all, cats]);
    await btn(p.locator('#list > li[data-id=b]'), '削除').click(); await delCat(p, '一'); await importText(p, text); await reload(p); d = await dump(p); eq('削除後の読み込みでも、削除したものは戻らない', [d.todos, byId(d.categories)], [[{ ...all[0], categories: ['k2'] }, all[2]], byId([cats[0]])]);
    const base = [d.todos, d.categories]; const K = { id: 'z', name: 'z', color: 'blue' };
    const cases = { 空ファイル: '', 途中で切れた: text.slice(0, -20), null: 'null', 配列: '[]', 版なし: '{"todos":[]}', todosがオブジェクト: '{"version":1,"todos":{}}', 要素null: pack([null]), 要素配列: pack([[]]), id数値: pack([mk('z', { id: 1 })]), id空: pack([mk('z', { id: '' })]), title数値: pack([mk('z', { title: 1 })]), title空白: pack([mk('z', { title: ' ' })]), done文字列: pack([mk('z', { done: 'true' })]), memoなし: pack([mk('z', { memo: undefined })]), createdAt文字列: pack([mk('z', { createdAt: '1' })]), createdAt無限: pack([mk('z')]).replace('1000', '1e999'), 優先度__proto__: pack([mk('z', { priority: '__proto__' })]), 期限null: pack([mk('z', { due: null })]), '2月30日': pack([mk('z', { due: '2026-02-30' })]), 非閏年: pack([mk('z', { due: '2100-02-29' })]), '13月': pack([mk('z', { due: '2026-13-01' })]), 日付桁不足: pack([mk('z', { due: '2026-1-1' })]), 重複ID: pack([mk('z'), mk('z')]), '重複__proto__': pack([mk('__proto__'), mk('__proto__')]), 混在: pack([mk('a', { title: '上書き' }), mk('z', { due: 'x' })]),
      カテゴリ一覧がオブジェクト: pack([mk('z')], {}), カテゴリ一覧null: '{"version":1,"categories":null,"todos":[]}', カテゴリnull: pack([], [null]), カテゴリ名数値: pack([], [{ ...K, name: 1 }]), カテゴリ名空白: pack([], [{ ...K, name: ' ' }]), カテゴリID空: pack([], [{ ...K, id: '' }]), カテゴリID数値: pack([], [{ ...K, id: 5 }]), カテゴリID重複: pack([], [K, { ...K, name: 'y' }]), カテゴリ名重複: pack([], [K, { ...K, id: 'y', name: ' z ' }]), 割り当てが文字列: pack([mk('z', { categories: 'k1' })], []), 割り当てに数値: pack([mk('z', { categories: [1] })], []), 正常カテゴリと不正TODO: pack([mk('z', { due: 'x' })], [K]) };
    for (const [n, t] of Object.entries(cases)) { await importText(p, t); d = await dump(p); eq(`拒否し既存不変: ${n}`, [(await notice(p)).includes('読み込めませんでした'), d.todos, d.categories], [true, ...base]); }
    // 更新番号のない旧形式(1.3.0 以前の書き出し)は従来どおり上書きし、この端末で削除した TODO とカテゴリも戻る(#5)
    await importText(p, pack(all, cats)); await reload(p); d = await dump(p); eq('旧形式の JSON では、削除した TODO とカテゴリも戻る', [d.todos, byId(d.categories)], [all, byId(cats)]);
    c = await ctx(); p = await open(c); await addCat(p, '既存'); await editCat(p, '既存', { color: 'olive' });
    const badColors = ['__proto__', 'red', '"><img src=x onerror=window.__xss=1>', 5, null, {}, 'BLUE'];
    await importText(p, pack([mk('t', { categories: ['c0', 'c1', 'なし'] })], [...badColors.map((color, i) => ({ id: 'c' + i, name: 'n' + i, color })), { id: 'e', name: '既存', color: 'bogus' }]));
    await reload(p); d = await dump(p); eq('不正な色は灰、既存の色は維持、存在しない割り当ては除外', [catState(d), d.todos[0].categories], [['既存:olive', ...badColors.map((_, i) => `n${i}:gray`)], ['c0', 'c1']]);
  });

  await run('ID の衝突', async (ctx) => {
    for (const [label, act, want] of [
      ['カテゴリを削除', async (p) => { await delCat(p, 'カテゴリ'); }, [['T-1', 'T-2'], []]],
      ['カテゴリを削除して元に戻す', async (p) => { await delCat(p, 'カテゴリ'); await p.click('#undo-button'); }, [['T-1', 'T-2'], ['カテゴリ']]],
      ['TODO を削除', async (p) => { await btn(row(p, 'T-1'), '削除').click(); }, [['T-2'], ['カテゴリ']]]]) {
      const c = await ctx(); let p = await open(c); await importText(p, pack([mk('1'), mk('2')], [{ id: '1', name: 'カテゴリ', color: 'blue' }])); await act(p);
      const see = async () => { const d = await dump(p); return [d.todos.map((t) => t.title), d.categories.map((x) => x.name)]; };
      const live = await see(); await settle(p); await shut(p); p = await open(c); eq(`TODO とカテゴリが同じ ID "1" で${label}(操作直後/開き直し後)`, [live, await see()], [want, want]);
    }
  });

  for (const special of ['TODO', 'カテゴリ']) await run(`HTML と特殊 ID(${special})`, async (ctx) => {
    let c = await ctx(), p = await open(c); const odd = ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'a"b\\]', ' ', '日本', evil], plainIds = odd.map((_, i) => 'n' + i);
    const ids = special === 'TODO' ? odd : plainIds, cids = special === 'TODO' ? plainIds : odd;
    await importText(p, pack(ids.map((i) => mk(i, { title: evil, memo: evil, categories: cids })), cids.map((i, n) => ({ id: i, name: evil + n, color: 'blue' }))));
    const safe = async (l) => { await p.waitForTimeout(100); eq(l, await p.evaluate((e) => [window.__xss ?? null, ({}).polluted ?? null, document.querySelectorAll('.page img,.page svg:not(button.delete > svg, button.split > svg),.page script,#undo img').length, [...document.querySelectorAll('#list .title')].every((x) => x.textContent === e)], evil), [null, null, 0, true]); };
    await safe('読み込み直後'); await reload(p); await safe('再読み込み後'); let d = await dump(p); eq('特殊 ID の TODO とカテゴリを保持', [d.todos.map((t) => t.id), d.todos.every((t) => t.categories.length === ids.length), d.categories.map((x) => x.id)], [[...ids].sort(), true, cids]);
    await p.locator('button.split').first().click(); eq('分割の入力画面でも、タイトルを文字のまま表示する', await p.textContent('#split-title'), evil); await safe('分割の入力画面'); await p.keyboard.press('Escape');
    await manage(p); for (let i = 0; i < ids.length; i++) {
      const li = p.locator('#category-list > li').nth(i); await openEdit(btn(li, '編集')); await li.locator('form input[value=pink]').check(); await btn(li.locator('form'), '保存').click(); await btn(li, '削除').click(); await p.click('#undo-button');
      const t = p.locator('#list > li').nth(i); await openEdit(btn(t, '編集')); await t.locator('form textarea').fill('途中'); }
    await safe('管理欄・編集欄・取り消し欄'); await shut(p); p = await open(c, { ls: {} }); eq('特殊 ID の下書き復元(控え消去後)', await p.locator('#list form textarea').evaluateAll((x) => x.map((y) => y.value)), ids.map(() => '途中'));
    for (let i = 0; i < ids.length; i++) await btn(p.locator('#list form').first(), '保存').click(); await reload(p); d = await dump(p);
    eq('特殊 ID の編集・色変更・削除・復元', [d.categories.map((x) => x.id), d.categories.every((x) => x.color === 'pink'), d.todos.every((t) => t.memo === '途中' && t.categories.length === ids.length), d.todos.length], [cids, true, true, ids.length]);
  });

  await run('旧版の引き継ぎ', async (ctx) => {
    const c = await ctx(); const items = [old('a', { due: '2026-12-31', priority: 'high', memo: 'm\nn' }), old('b', { done: true, createdAt: 2000 })];
    let p = await open(c, { ls: { [KEY]: JSON.stringify({ version: 1, todos: items }), 'local-todo:settings': '{"filter":"open","sort":"due"}', 'local-todo:draft:add': '{"title":"旧下書き","due":"2027-01-01","priority":"low"}', 'local-todo:draft:edit:a': '{"memo":"旧編集"}' } });
    const see = async () => [(await dump(p)).todos, await p.locator('input[name=filter]:checked').getAttribute('value'), await p.inputValue('#sort'), await p.inputValue('#add-title'), await p.inputValue('#add-due'), await p.locator('#list form textarea').inputValue()];
    const want = [items.map((t) => ({ ...t, status: t.done ? 'close' : 'open', categories: [] })), 'open', 'due', '旧下書き', '2027-01-01', '旧編集'];
    eq('TODO・設定・下書きを引き継ぐ', await see(), want); await settle(p); await shut(p); p = await open(c, { ls: {} }); eq('引き継ぎ後に localStorage を消しても残る', await see(), want);
    await inAdd(p, () => p.click('#add-form button[type=submit]')); await btn(p.locator('#list form'), 'キャンセル').click(); await addCat(p, '新'); await shut(p); p = await open(c); eq('引き継いだ下書きが復活しない', [await p.inputValue('#add-title'), await p.locator('#list form').count(), (await dump(p)).todos.length], ['', 0, 3]);
    await importText(p, JSON.stringify({ version: 1, todos: items })); eq('旧形式 JSON の読み込み', (await dump(p)).todos.length, 3);
  });

  await run('タイムゾーン', async (ctx) => {
    const list = ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'].map((d) => mk(d, { due: d })), E = '期限切れ', T = '今日が期限', F = '期限';
    for (const [tz, iso, want] of [['Asia/Tokyo', '2026-12-24T14:59:50Z', [E, T, F, F]], ['Asia/Tokyo', '2026-12-24T15:00:00Z', [E, E, T, F]], ['America/Los_Angeles', '2026-12-25T07:59:50Z', [E, T, F, F]], ['America/Los_Angeles', '2026-12-25T08:00:00Z', [E, E, T, F]], ['America/Los_Angeles', '2026-12-24T15:00:00Z', [E, T, F, F]]]) {
      const c = await ctx({ timezoneId: tz }); const p = await open(c, { ls: { [KEY]: pack(list) }, time: new Date(iso) });
      const labels = async () => { const o = []; for (const t of list) o.push((await p.locator(`#list > li[data-id="${t.id}"] .meta span`).nth(1).textContent()).split(':')[0]); return o; };
      eq(`${tz} ${iso}`, await labels(), want); if (iso.includes('59:50')) { await p.clock.runFor(41000); eq(`${tz} 開いたまま0時を越える`, await labels(), [E, E, T, F]); }
    }
  });

  await run('大量・長文・360px', async (ctx) => {
    const cats = Array.from({ length: 20 }, (_, i) => ({ id: 'k' + i, name: 'カテゴリ' + i, color: 'blue' })), vp = { viewport: { width: 360, height: 740 } };
    const many = Array.from({ length: 500 }, (_, i) => mk('n' + i, { title: '項目' + i, createdAt: i, done: i % 5 === 0, categories: ['k' + (i % 20), 'k' + ((i + 1) % 20)] }));
    let c = await ctx(vp), p = await open(c, { ls: { [KEY]: pack(many, cats) } }); eq('500件表示', (await titles(p)).length, 500);
    const time = async (n, fn, max = 2000) => { const t = Date.now(); await fn(); const ms = Date.now() - t; console.log(`INFO ${n}: ${ms}ms`); eq(`${n} ${max}ms 未満`, ms < max, true); };
    await time('500件で追加', () => add(p, 'X')); await time('500件で検索', () => p.fill('#search', '項目499')); eq('検索結果', await titles(p), ['項目499']); await p.fill('#search', '');
    await time('500件でカテゴリ絞り込み', () => p.selectOption('#category-filter', 'id:k3')); eq('絞り込み結果', (await titles(p)).length, 50); await p.selectOption('#category-filter', 'all');
    await time('500件で完了', () => setDone(p.locator('#list > li[data-id=n499]'), true)); await time('101件を一括削除', () => p.click('#clear-done')); await time('一括で元に戻す', () => p.click('#undo-button')); await time('500件で色変更', () => editCat(p, 'カテゴリ3', { color: 'pink' }));
    await time('500件で再読み込み', () => reload(p), 5000); eq('再読み込み後の件数', (await titles(p)).length, 501); eq('500件 横はみ出し', await overflow(p), 0);
    const long = 'W'.repeat(3000); c = await ctx(vp); p = await open(c); await addCat(p, long); await add(p, long, [long]); eq('3000文字 一覧', await overflow(p), 0); await openEdit(btn(p.locator('#list > li'), '編集')); await openEdit(btn(p.locator('#category-list > li'), '編集')); eq('3000文字 編集中', await overflow(p), 0);
    await btn(p.locator('#list form'), 'キャンセル').click(); await btn(p.locator('#category-list form'), 'キャンセル').click(); await delCat(p, long); const b = await p.locator('#undo').boundingBox(); eq('3000文字 取り消し欄', [await overflow(p), b.x >= 0 && b.x + b.width <= 360 && b.height < 120], [0, true]);
    for (const [n, s] of [['空白なし英字1万文字', 'W'.repeat(1e4)], ['日本語10万文字', 'あ'.repeat(1e5)], ['空白なし英字10万文字', 'W'.repeat(1e5)]]) {
      c = await ctx(vp); c.setDefaultTimeout(90000); p = await open(c); const t = Date.now(); await add(p, s); console.log(`INFO ${n}で追加: ${Date.now() - t}ms`); await settle(p); await reload(p); eq(`${n}の保持とはみ出し(一覧の表示は1,000文字まで)`, [(await dump(p)).todos[0].title === s, (await titles(p))[0] === `${s.slice(0, 1000)}…`, await overflow(p)], [true, true, 0]); }
  });

  await run('開閉の反復', async (ctx) => {
    let noLs = 0; const spy = (k) => { try { window.__ls = localStorage.getItem(k) !== null; } catch { window.__ls = false; } }; const again = async (c) => { const p = await open(c, { init: spy, arg: KEY }); if (!await p.evaluate(() => window.__ls)) noLs++; return p; };
    { const c = await ctx(); let p = await open(c); await addCat(p, '甲'); await addCat(p, '乙'); let lost = 0; const want = new Map(), colors = ['blue', 'green', 'purple', 'brown', 'sky', 'pink', 'olive', 'teal', 'gray']; let color = '';
      for (let i = 0; i < CYCLES; i++) {
        const k = i % 4; if (k === 0) { await add(p, 'S' + i, ['甲']); want.set('S' + i, ['甲']); } if (k === 1) { await edit(p, 'S' + (i - 1), async (f) => { await f.locator('input[type=text]').fill('E' + i); await pick(f, '乙', true); }); want.delete('S' + (i - 1)); want.set('E' + i, ['甲', '乙']); }
        if (k === 2) { color = colors[(i >> 2) % 9]; await editCat(p, '甲', { color }); } if (k === 3 && i % 8 === 7) { await btn(row(p, 'E' + (i - 2)), '削除').click(); want.delete('E' + (i - 2)); }
        await shut(p); p = await again(c); const d = await dump(p); const g = tagsOf(d); if (JSON.stringify(Object.entries(g).sort()) !== JSON.stringify([...want].sort()) || (color && d.categories[0].color !== color)) { lost++; console.log('  不一致', i, JSON.stringify(g)); }
      } eq(`変更直後に閉じる(同一プロファイルで累積)${CYCLES}回の消失`, lost, 0); console.log(`INFO 起動時に localStorage が空に見えた回数 ${noLs}/${CYCLES}`); noLs = 0; }
    { const c = await ctx(); let p = await open(c), lost = 0; await add(p, 'base');
      for (let i = 0; i < CYCLES; i++) { await fillAdd(p, '#add-title', '途中' + i); if (i === 0) await openEdit(btn(row(p, 'base'), '編集')); await p.locator('#list form textarea').fill('メモ' + i); await shut(p); p = await again(c);
        if (await p.inputValue('#add-title') !== '途中' + i || await p.locator('#list form textarea').inputValue().catch(() => null) !== 'メモ' + i) { lost++; console.log('  下書き不一致', i); if (!await p.locator('#list form').count()) await openEdit(btn(row(p, 'base'), '編集')); } }
      eq(`入力途中で閉じる(累積)${CYCLES}回の消失`, lost, 0); console.log(`INFO 起動時に localStorage が空に見えた回数 ${noLs}/${CYCLES}`); noLs = 0; }
    for (const kind of ['変更直後', '入力途中']) for (const how of ['閉じる', '再読み込み']) {
      let lost = 0; const one = async () => { const c = await context(); try { let p = await open(c); if (kind === '変更直後') await add(p, 'v'); else await fillAdd(p, '#add-title', 'v'); if (how === '閉じる') { await shut(p); p = await again(c); } else await reload(p); const got = kind === '変更直後' ? (await titles(p))[0] : await p.inputValue('#add-title'); if (got !== 'v') lost++; } finally { await c.close(); } };
      for (let i = 0; i < 80; i += 8) await Promise.all(Array.from({ length: 8 }, one)); eq(`${kind}に${how}(新規コンテキスト、8並列)80回の消失`, lost, 0); if (how === '閉じる') { console.log(`INFO 起動時に localStorage が空に見えた回数 ${noLs}/80`); noLs = 0; } }
    { const dir = fs.mkdtempSync(path.join(TMP, 'profile-')); let lost = 0; try { for (let i = 0; i < 8; i++) { const c = watch(await chromium.launchPersistentContext(dir)); const p = await open(c); if (i && ((await titles(p)).length !== i || await p.inputValue('#add-title') !== '途中' + (i - 1))) lost++; if (i) await fillAdd(p, '#add-title', ''); await add(p, 'R' + i); await fillAdd(p, '#add-title', '途中' + i); await shut(p); await c.close(); } } finally { fs.rmSync(dir, { recursive: true, force: true }); } eq('ブラウザごと再起動 7回の消失', lost, 0); }
  });

  // 控えを使えなくして、IndexedDB だけで確かめる。控えに救われて、消失が見えなくなるのを防ぐため
  await run('続けて変更した直後の再読み込み', async (ctx) => {
    // __hold の間は、読み取りの往復を続けて統合を終わらせない。__saved は、このタブの書き込みのうち確定した最新の番号
    const holdMerge = () => {
      window.__saved = 0; const { put, getAll, get } = IDBObjectStore.prototype;
      IDBObjectStore.prototype.put = function (v, k) { if (String(k).startsWith('tab:')) { const n = JSON.parse(v).clock; this.transaction.addEventListener('complete', () => { window.__saved = n; }); } return put.call(this, v, k); };
      IDBObjectStore.prototype.getAll = function (...a) { const wait = () => { if (window.__hold) get.call(this, 'doc').onsuccess = wait; }; if (this.transaction.db.name === 'local-todo') wait(); return getAll.apply(this, a); };
    };
    const status = (p) => p.locator('#list .status').getAttribute('data-status'), ST = ['open', 'inprogress', 'close'];
    const press = async (p, n) => { await p.locator('#list .status').focus(); for (let i = 0; i < n; i++) await p.keyboard.press('Enter'); };
    { const c = await ctx(); await c.addInitScript(breaker, ['ls']); await c.addInitScript(holdMerge); const p = await open(c); await add(p, 'A'); await settle(p);
      const start = await p.evaluate(() => window.__saved); await p.evaluate(() => { window.__hold = true; }); await press(p, 5);
      eq('統合が終わらなくても、最後の変更まで確定する', await p.waitForFunction((n) => window.__saved === n, start + 5, { timeout: 3000 }).then(() => true, () => false), true);
      await reload(p); eq('統合の途中で再読み込みしても、最後の変更が残る', await status(p), ST[5 % 3]);
      await p.evaluate(() => { window.__hold = true; }); const was = ST.indexOf(await status(p)); await press(p, 4); await p.evaluate(() => { window.__hold = false; }); await settle(p);
      const kept = await idb(c, {}); eq('取り消した統合は後でやり直す', [Object.keys(kept).filter((k) => k.startsWith('tab:')), JSON.parse(kept.doc).clock], [[], await p.evaluate(() => window.__saved)]);
      await reload(p); eq('やり直した統合の内容', await status(p), ST[(was + 4) % 3]); eq('保存失敗の通知は出ない', (await notice(p)).includes('保存できませんでした'), false); }
    { const c = await ctx(); await c.addInitScript(breaker, ['ls']); const p = await open(c); await add(p, 'A'); await settle(p); let lost = 0, now = 0;
      for (let i = 0; i < CYCLES; i++) { const n = [2, 4, 5][i % 3]; await press(p, n); await reload(p); const got = ST.indexOf(await status(p)); if (got !== (now + n) % 3) lost++; now = got; }
      eq(`続けて切り替えて直ちに再読み込み ${CYCLES}回の消失`, lost, 0); }
  });

  // 通知と控えを使えなくし、別のタブの統合や更新確認が IndexedDB を使っている間の変更が残るか(#35、#19)
  await run('待たされる間の変更', async (ctx) => {
    const tabs = async (c) => { const p = await c.newPage(); await p.goto(BLANK); const n = await p.evaluate(() => new Promise((done, fail) => { const q = indexedDB.open('local-todo-tabs', 1); q.onerror = fail; q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => { const r = q.result.transaction('kv').objectStore('kv').getAllKeys(); r.onsuccess = () => { q.result.close(); done(r.result.length); }; }; })); await p.close(); return n; };
    for (const how of ['閉じる', '再読み込み']) {
      const c = await ctx(); await c.addInitScript(deaf, true); await c.addInitScript(holdDb, false); const a = await open(c); let b = await open(c); await add(b, '前'); await settle(b);
      await a.evaluate(() => { window.__hold = true; }); await add(a, 'A'); await a.waitForFunction(() => window.__held);
      await add(b, 'B'); await setDone(row(b, '前'), true); if (how === '閉じる') { await shut(b); await settle(a); } else await b.reload(); // 閉じた後も統合を続ける
      await a.evaluate(() => { window.__hold = false; }); if (how === '閉じる') { await settle(a); await shut(a); b = await open(c); } else { await b.waitForSelector('#main:not([hidden])'); }
      eq(`別のタブの統合の途中で変更してすぐ${how}`, (await dump(b)).todos.map((t) => [t.title, t.done]).sort(), [['A', false], ['B', false], ['前', true]]);
      await settle(b); eq(`統合した後は、別に書いた内容を残さない: ${how}`, await tabs(c), 0);
      await btn(row(b, 'B'), '削除').click(); await settle(b); await shut(b); b = await open(c); eq(`その後の削除も復活しない: ${how}`, await titles(b), ['A', '前'].sort());
    }
    { const c = await ctx(); await idb(c, { doc: pack([mk('1')], []) }); await c.addInitScript(deaf, true); await c.addInitScript(slowDb, 5500); await c.addInitScript(holdDb, true); const p = await open(c); await p.waitForFunction(() => window.__held); await add(p, 'X'); await reload(p); eq('更新確認の途中で変更してすぐ再読み込み', await titles(p), ['T-1', 'X']); }
  });

  await run('遅れて開く IndexedDB', async (ctx) => {
    for (const ms of [6000, 13500]) {
      const c = await ctx(); await idb(c, { doc: pack([mk('1')], []) }); const p = await open(c, { ls: {}, init: slowDb, arg: ms }); const own = ms === 6000 ? ['先に追加'] : []; for (const t of own) await add(p, t); const first = await titles(p); // 変更すると、開くのを待つ時間が延びる
      const shown = await p.waitForFunction((n) => document.querySelectorAll('#list > li').length === n, own.length + 1, { timeout: 12000 }).then(() => true, () => false);
      eq(`${ms}ms 後に開くと、操作しなくても表示する`, [first, shown, await titles(p)], [own, true, ['T-1', ...own].sort()]); await settle(p); await shut(p); const q = await open(c, { ls: {} }); eq(`${ms}ms 後に開く前の変更も残る`, await titles(q), ['T-1', ...own].sort());
    }
  });

  // 2つのデータベースの片方だけの故障と、ロックの応答がない場合
  await run('片方のデータベースの故障', async (ctx) => {
    // window.__bad = { name, how }。how: throw は書き込みの開始が例外、abort は確定前に中止(wait ミリ秒後)。open: none は応答なし、error は例外、数値はその時間だけ遅れる。delays: { 名前: 時間 } は複数を遅らせる
    const partly = (first) => {
      window.__bad = first; const is = (name, how) => window.__bad?.name === name && window.__bad.how === how;
      const { transaction } = IDBDatabase.prototype, { put, get } = IDBObjectStore.prototype, { open: openDb } = IDBFactory.prototype;
      IDBDatabase.prototype.transaction = function (...a) { if (a[1] === 'readwrite' && is(this.name, 'throw')) throw new Error('x'); const tx = transaction.apply(this, a); if (a[1] === 'readwrite' && is(this.name, 'abort')) tx.commit = () => {}; return tx; };
      IDBObjectStore.prototype.put = function (...a) { const r = put.apply(this, a); if (is(this.transaction.db.name, 'abort')) { const end = Date.now() + (window.__bad.wait ?? 0); const spin = () => { if (Date.now() >= end) { try { this.transaction.abort(); } catch { /* 中止済み */ } } else get.call(this, 'doc').onsuccess = spin; }; r.addEventListener('success', spin); } return r; };
      IDBFactory.prototype.open = function (name, ...a) {
        const how = first?.name === name ? first.open : first?.delays?.[name]; if (how === 'none') return {}; if (how === 'error') throw new Error('x'); if (how === undefined) return openDb.call(this, name, ...a);
        const q = {}; setTimeout(() => { const r = openDb.call(this, name, ...a); for (const n of ['onupgradeneeded', 'onsuccess', 'onerror']) r[n] = (e) => { try { q.result = r.result; } catch { /* 開けなかった */ } q[n]?.(e); }; }, how); return q;
      };
    };
    const MAIN = 'local-todo', TABS = 'local-todo-tabs', warned = async (p) => (await notice(p)).includes('変更を保存できませんでした');
    for (const [label, bad] of [['開始が例外', { how: 'throw' }], ['すぐ中止', { how: 'abort' }], ['もう片方の確定より後に中止', { how: 'abort', wait: 100 }]]) {
      const c = await ctx(); await c.addInitScript(deaf, true); let p = await open(c, { init: partly, arg: null }); await add(p, '前'); await settle(p); const before = await warned(p);
      await p.evaluate((b) => { window.__bad = b; }, { name: MAIN, ...bad }); await add(p, '故障中'); await p.waitForTimeout(500); const during = await warned(p); const n = dialogs.length; await shut(p); const asked = dialogs.slice(n);
      p = await open(c); eq(`localStorage と ${MAIN} に書けない(${label}): 通知と確認が出て、復旧後に戻る`, [before, during, asked, await titles(p), await warned(p)], [false, true, ['beforeunload'], ['前', '故障中'].sort(), false]);
    }
    { const c = await ctx(); await c.addInitScript(deaf, true); const p = await open(c, { init: partly, arg: null }); await p.evaluate((name) => { window.__bad = { name, how: 'throw' }; }, MAIN); await add(p, 'X'); await settle(p); const during = await warned(p); await p.evaluate(() => { window.__bad = null; }); await p.waitForTimeout(2600); const n = dialogs.length, after = await warned(p); await shut(p);
      eq(`${MAIN} が直ると、操作しなくても保存し、通知と確認が消える`, [during, after, dialogs.length - n], [true, false, 0]); }
    for (const [label, bad] of [['応答しない', { open: 'none' }], ['開けない', { open: 'error' }], ['書き込みが例外', { how: 'throw' }], ['書き込みが中止', { how: 'abort' }]]) {
      const c = await ctx(); await idb(c, { doc: pack([mk('1')], []) }); const t = Date.now(); let p = await open(c, { ls: {}, init: partly, arg: { name: TABS, ...bad } }); const ms = Date.now() - t; const first = await titles(p);
      await add(p, 'X'); await settle(p); const said = [await warned(p), await p.textContent('#store-status')]; const n = dialogs.length; await shut(p); const asked = dialogs.length - n; p = await open(c, { ls: {} }); console.log(`INFO ${TABS} だけ${label}: 起動 ${ms}ms`);
      eq(`${TABS} だけ${label}: 起動を長く待たせず、データが残り、誤った警告を出さない`, [ms < 3000, first, said, asked, await titles(p)], [true, ['T-1'], [false, ''], 0, ['T-1', 'X']]);
    }
    const leftover = async (c) => { await idb(c, { doc: pack([mk('1')], []) }); const q = await c.newPage(); await q.goto(BLANK); await q.evaluate(([name, text]) => new Promise((done, fail) => { const r = indexedDB.open(name, 1); r.onerror = fail; r.onupgradeneeded = () => r.result.createObjectStore('kv').put(text, 'tab:zzz:000000001'); r.onsuccess = () => { r.result.close(); done(); }; }), [TABS, pack([mk('2')], [])]); await q.close(); };
    // 起動の制限(4秒)の前と後
    for (const ms of [1000, 5000]) { const c = await ctx(), got = []; await leftover(c); c.on('page', (p) => p.on('download', (d) => { got.push(d.path().then((f) => JSON.parse(fs.readFileSync(f, 'utf8')).todos.map((t) => t.title).sort())); }));
      const p = await open(c, { ls: {}, init: partly, arg: { delays: { [MAIN]: ms, [TABS]: ms + 100 } } }); await p.waitForFunction(() => document.querySelectorAll('#list > li').length === 2, null, { timeout: 4000 }).catch(() => {}); await settle(p); eq(`両方が ${ms}ms 以上遅れても、${TABS} だけにある変更を更新前の書き出しに含める`, [await titles(p), await Promise.all(got)], [['T-1', 'T-2'], [['T-1', 'T-2']]]); }
    { const c = await ctx(); await leftover(c);
      const p = await open(c, { ls: {}, init: partly, arg: { name: TABS, open: 2000 } }); const first = await titles(p); await p.waitForFunction(() => document.querySelectorAll('#list > li').length === 2, null, { timeout: 4000 }).catch(() => {}); eq(`${TABS} が遅れて開いたら、残っていた変更を読み直す`, [first, await titles(p)], [['T-1'], ['T-1', 'T-2']]); }
    { const c = await ctx(), got = []; const p = await c.newPage(); p.on('download', (d) => { got.push(d.path().then((f) => JSON.parse(fs.readFileSync(f, 'utf8')).todos.map((t) => t.title))); });
      await p.addInitScript(([k, v]) => { if (location.protocol === 'about:') return; localStorage.setItem(k, v); IDBFactory.prototype.open = () => { throw new Error('x'); }; const real = LockManager.prototype.request; LockManager.prototype.request = function (name, ...a) { if (!name.includes(':backup:')) return real.call(this, name, ...a); window.__answer = a.at(-1); return new Promise(() => {}); }; }, [KEY, pack([mk('1')], [])]);
      await p.goto(APP); const up = await p.waitForSelector('#main:not([hidden])', { timeout: 6000 }).then(() => true, () => false); if (up) await add(p, '更新後'); await settle(p); const n = got.length; await p.evaluate(() => { window.__answer({ name: 'x' }); }); await settle(p);
      eq('ロックの応答がなくても起動し、遅れて応答しても、更新前の内容を1回だけ書き出す', [up, n, await Promise.all(got)], [true, 1, [['T-1']]]); }
  });

  finish();
});
