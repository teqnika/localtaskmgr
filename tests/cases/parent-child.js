// 分割で作った TODO の親子関係(#67)。並びと表示、絞り込み、状態の連動、続けて押したとき、削除と元に戻す、保存と JSON、2つのタブ、旧版 1.6.1 との同時使用、画面の表示
const { FILE, oldVersion, main } = require('../lib/support');
const { mk, start } = require('../lib/harness');

main(async () => {
  const { eq, install, open, reload, shut, settle, idb, dump, titles, row, setDone, edit, importText, overflow, run, finish } = await start();
  const at = (c, f, o) => { install(f); return open(c, o); };
  const load = (p, todos) => importText(p, JSON.stringify({ version: 1, categories: [], todos }));
  const split = async (p, t, text) => { await p.locator(`[aria-label="分割: ${t}"]`).click(); await p.fill('#split-lines', text); await p.click('#split-form button[type=submit]'); };
  const del = (p, t) => p.locator(`[aria-label="削除: ${t}"]`).click();
  const status = (p, t) => row(p, t).locator('button.status');
  const st = (p, ...ts) => Promise.all(ts.map((t) => status(p, t).getAttribute('data-status')));
  const filter = (p, v) => p.locator(`input[name=filter][value=${v}]`).check({ force: true });
  // 上から順に、子として字下げした行は「- 」、親の名前を見せる行は「<親>」を付ける
  const tree = (p) => p.evaluate(() => [...document.querySelectorAll('#list > li')].map((li) => {
    const parent = li.querySelector('p.parent:not([hidden])');
    return `${li.classList.contains('child') ? '- ' : ''}${li.querySelector('.title').textContent}${parent ? `<${parent.textContent}>` : ''}`;
  }));
  const progress = (p, t) => row(p, t).locator('.progress:not([hidden])').allTextContents();
  const key = async (p, t, k) => { await status(p, t).focus(); await p.keyboard.press(k); };
  const family = async (p) => { await load(p, [mk('p', { title: '親', due: '2030-01-05' }), mk('x', { title: '早', due: '2030-01-01' }), mk('y', { title: '遅', due: '2030-01-09' })]); await split(p, '親', 'a\nb'); };

  await run('並びと表示', async (ctx) => {
    const p = await at(await ctx(), FILE); await family(p);
    eq('子は親のすぐ下に、書いた順に並ぶ', await tree(p), ['早', '親', '- a', '- b', '遅']);
    eq('親に進み具合を表示し、子のない TODO には出さない', [await progress(p, '親'), await progress(p, '早'), await progress(p, 'a')], [['子 0/2 完了'], [], []]);
    eq('子の行に「分割」ボタンはなく、読み上げ用に親の名前がある', [await row(p, 'a').locator('button.split').isVisible(), await row(p, '親').locator('button.split').isVisible(), await row(p, 'a').locator('p.sr-only').first().textContent()], [false, true, '親: 親']);
    await edit(p, 'b', (f) => f.locator('input[type=date]').fill('2029-01-01'));
    eq('並び順は、同じ親の子の中で効く', await tree(p), ['早', '親', '- b', '- a', '遅']);
    await setDone(row(p, 'b'), true); await p.mouse.move(0, 0);
    eq('Closed の子は、同じ親の子の中で下になる', [await tree(p), await progress(p, '親')], [['早', '親', '- a', '- b', '遅'], ['子 1/2 完了']]);
    await split(p, '親', 'c'); eq('親をもう一度分割すると、子が増える', [(await tree(p)).slice(1, 5), await progress(p, '親')], [['親', '- c', '- a', '- b'], ['子 1/3 完了']]);
    await edit(p, '親', (f) => f.locator('input[type=text]').fill('新')); eq('親の名前を変えると、子の表示も変わる', await row(p, 'a').locator('p.sr-only').first().textContent(), '親: 新');
  });

  await run('絞り込み', async (ctx) => {
    const p = await at(await ctx(), FILE); await family(p); await key(p, 'a', 'Enter');
    await filter(p, 'inprogress'); eq('親が表示されない子は、字下げせず、親の名前を表示する', await tree(p), ['a<親: 親>']);
    await filter(p, 'all'); await p.fill('#search', '親'); eq('親だけが当てはまれば親だけを表示し、件数は全部の子で数える', [await tree(p), await progress(p, '親')], [['親'], ['子 0/2 完了']]);
    await p.fill('#search', ''); eq('解除すると元の並びに戻る', await tree(p), ['早', '親', '- a', '- b', '遅']);
  });

  await run('状態の連動', async (ctx) => {
    const p = await at(await ctx(), FILE); await family(p); await key(p, '親', 'Enter');
    await key(p, 'a', 'Shift+Enter'); eq('子の一部が Closed でも、親は変わらない', [await st(p, '親', 'a', 'b'), await p.textContent('#message')], [['inprogress', 'close', 'open'], '状態を Closed にしました。']);
    await key(p, 'b', 'Shift+Enter'); eq('最後の子が Closed になると、親も Closed になり、知らせる', [await st(p, '親', 'a', 'b'), await p.textContent('#message'), await progress(p, '親')], [['close', 'close', 'close'], 'Closed にしました(親も Closed)。', ['子 2/2 完了']]);
    eq('親子がまとまって下に並ぶ', await tree(p), ['早', '遅', '親', '- a', '- b']);
    await key(p, 'b', 'Shift+Enter'); eq('子を未完了に戻すと、親も前の状態に戻る', [await st(p, '親', 'a', 'b'), await p.textContent('#message')], [['inprogress', 'close', 'inprogress'], 'In-Progress にしました(親も In-Progress)。']);
    await key(p, 'b', 'Enter'); await settle(p); await reload(p); await key(p, 'b', 'Enter'); eq('開き直した後は、親は Open に戻る', await st(p, '親', 'b'), ['open', 'open']);
    await key(p, '親', 'Shift+Enter'); eq('親を Closed にしても、子は変わらない', await st(p, '親', 'a', 'b'), ['close', 'close', 'open']);
    await key(p, 'b', 'Enter'); eq('Closed の親の子を In-Progress にしても、親は変わらない', await st(p, '親', 'b'), ['close', 'inprogress']);
    await key(p, '親', 'Enter'); eq('親を Open にしても、子は変わらない', await st(p, '親', 'a', 'b'), ['open', 'close', 'inprogress']);
    await filter(p, 'inprogress'); await key(p, 'b', 'Enter'); await filter(p, 'all'); eq('親が表示されていなくても連動する', await st(p, '親', 'b'), ['close', 'close']);
  });

  await run('続けて押す', async (ctx) => {
    const p = await at(await ctx(), FILE); await family(p); await setDone(row(p, 'a'), true); await p.mouse.move(0, 0);
    const box = await status(p, 'b').boundingBox(); await p.mouse.move(box.x + 9, box.y + 9);
    const before = await tree(p); await p.mouse.down({ button: 'right' }); await p.mouse.up({ button: 'right' });
    eq('最後の子を Closed にしても、ポインターが離れるまで親子は動かない', [await st(p, '親', 'b'), await tree(p)], [['close', 'close'], before]);
    await p.mouse.down(); await p.mouse.up(); eq('続けて押すと同じ子が変わり、親も戻る', await st(p, '親', 'b', '遅', '早'), ['open', 'open', 'open', 'open']);
    await p.mouse.down({ button: 'right' }); await p.mouse.up({ button: 'right' }); await p.mouse.move(0, 0);
    eq('離れると、親子が下に移る', await tree(p), ['早', '遅', '親', '- a', '- b']);
  });

  await run('削除と元に戻す', async (ctx) => {
    const c = await ctx(); const p = await at(c, FILE); await family(p); const before = await tree(p);
    await del(p, '親'); eq('親を削除すると、子は独立した TODO として残る', [await tree(p), await row(p, 'a').locator('button.split').isVisible()], [['早', 'a', 'b', '遅'], true]);
    await p.click('#undo-button'); eq('元に戻すと、親子に戻る', await tree(p), before);
    await del(p, 'a'); eq('子を削除すると、件数が減る', [await tree(p), await progress(p, '親')], [['早', '親', '- b', '遅'], ['子 0/1 完了']]);
    await p.click('#undo-button'); eq('子の削除を元に戻すと、同じ親の子に戻る', await tree(p), before);
    await del(p, 'a'); await del(p, '親'); await p.click('#undo-button'); await p.click('#undo-button'); eq('子、親の順に削除して元に戻しても、親子に戻る', await tree(p), before);
    await setDone(row(p, 'a'), true); await setDone(row(p, '親'), true); await p.mouse.move(0, 0); await p.click('#clear-done');
    eq('一括削除で Closed の親が消えても、未完了の子は残る', await tree(p), ['早', 'b', '遅']);
    await p.click('#undo-button'); eq('一括削除を元に戻すと、親子に戻る', await tree(p), ['早', '遅', '親', '- b', '- a']);
    await del(p, '親'); await split(p, 'b', 'b1'); await p.click('#undo-button');
    eq('親のいない間に子を分割してから親を戻しても、2段までで、どれも消えない', [(await tree(p)).sort(), (await tree(p)).includes('- b')], [['- a', '- b1', 'b', '早', '親', '遅'].sort(), false]);
    await del(p, 'b1'); await del(p, 'a'); await settle(p); const id = (await dump(p)).todos.find((t) => t.title === 'b').id; await shut(p);
    eq('削除した子の親の記録は、保存データに残らない', Object.keys(JSON.parse((await idb(c, {})).doc).cells).filter((k) => k.startsWith('parent:')), [`parent:${id}`]);
  });

  await run('保存と JSON', async (ctx) => {
    const c = await ctx(); let p = await at(c, FILE); await family(p); const want = await tree(p);
    await settle(p); await reload(p); eq('再読み込みしても親子のまま', await tree(p), want);
    for (let i = 0; i < 3; i++) { await shut(p); p = await at(c, FILE); } eq('開き直しを繰り返しても親子のまま', await tree(p), want);
    await settle(p); await shut(p); p = await at(c, FILE, { ls: {} }); eq('localStorage が空でも親子のまま', await tree(p), want);
    const ls = await p.evaluate(() => ({ ...localStorage })); await shut(p); await idb(c, null); p = await at(c, FILE, { ls }); eq('IndexedDB が空でも親子のまま', await tree(p), want);
    const { text } = await dump(p); const q = await at(await ctx(), FILE); await importText(q, text); eq('JSON を別のプロファイルで読み込むと同じ親子になる', await tree(q), want);
    await importText(q, text); eq('もう一度読み込んでも変化なし', [await tree(q), /変化なし 5件/.test(await q.textContent('#message'))], [want, true]);
    const { v, ...old } = JSON.parse(text).todos.find((t) => t.title === 'a'); await importText(q, JSON.stringify({ version: 1, categories: [], todos: [{ ...old, memo: '旧形式' }] }));
    eq('番号のない旧形式で上書きしても、親子のまま', [await tree(q), await row(q, 'a').locator('.memo').textContent()], [want, '旧形式']);
    // 壊れた記録: 循環、自分自身、存在しない親、文字列でない値
    const bad = JSON.parse(text); const [i, j, k, l, m] = bad.todos.map((t) => t.id); const s = [99, 'z'];
    bad.cells = { [`parent:${i}`]: { v: j, s }, [`parent:${j}`]: { v: i, s }, [`parent:${k}`]: { v: k, s }, [`parent:${l}`]: { v: 'none', s }, [`parent:${m}`]: { v: { x: 1 }, s } };
    const r = await at(await ctx(), FILE); await importText(r, JSON.stringify(bad)); eq('親の記録がおかしくても、TODO はすべて表示する', [(await tree(r)).sort(), await r.locator('.item.child').count()], [['a', 'b', '早', '親', '遅'].sort(), 0]);
  });

  await run('2つのタブ', async (ctx) => {
    const c = await ctx(); const a = await at(c, FILE); await load(a, [mk('p', { title: '親' })]); await settle(a); const b = await at(c, FILE);
    await split(a, '親', '1\n2'); await settle(b); eq('別のタブにも親子で現れる', await tree(b), ['親', '- 1', '- 2']);
    await key(a, '1', 'Shift+Enter'); await settle(b); await key(b, '2', 'Shift+Enter'); await settle(a); eq('別々のタブで子を Closed にしても、親が Closed になる', [await st(a, '親'), await st(b, '親')], [['close'], ['close']]);
    await key(a, '1', 'Enter'); await settle(b); eq('自動で Closed にしたのが別のタブなら、親は Open に戻る', [await st(a, '親'), await st(b, '親')], [['open'], ['open']]);
    await b.locator('#list .title', { hasText: /^2$/ }).click(); await b.locator('form.edit textarea').fill('途中'); await del(a, '2'); await settle(b);
    eq('編集中の子が別のタブで削除されても、入力が残り、親の下に表示する', [await b.locator('form.edit textarea').inputValue(), await b.locator('#list > li').count()], ['途中', 3]);
    await b.locator('form.edit button[type=submit]').click(); await settle(a); eq('保存すると、親子として戻る', [(await tree(a)).sort(), (await tree(b)).sort()], [['- 1', '- 2', '親'], ['- 1', '- 2', '親']]);
  });

  await run('旧版 1.6.1 との同時使用', async (ctx) => {
    const V = oldVersion('1.6.1'); const c = await ctx(); let o = await at(c, V); await load(o, [mk('p', { title: '親' })]); await settle(o); const n = await at(c, FILE);
    await split(n, '親', '1\n2'); await settle(o); eq('旧版のタブには、独立した TODO として現れる', await titles(o), ['1', '2', '親']);
    await setDone(row(o, '1'), true); await edit(o, '2', (f) => f.locator('textarea').fill('旧版で変更')); await settle(n); eq('旧版で変えても親子のまま', [await tree(n), await st(n, '1')], [['親', '- 2', '- 1'], ['close']]);
    await shut(n); await shut(o); o = await at(c, V); await setDone(row(o, '1'), false); await split(o, '親', '旧'); await settle(o); await shut(o);
    const q = await at(c, FILE); eq('旧版に戻して変更し、もう一度更新しても親子が残る。旧版で分割した分は独立した TODO になる', [(await tree(q)).sort(), await row(q, '2').locator('.memo').textContent()], [['- 1', '- 2', '旧', '親'].sort(), '旧版で変更']);
    const old = await at(await ctx(), V); await importText(old, (await dump(q)).text); eq('書き出した JSON を旧版で読み込んでも、TODO は失われない', await titles(old), ['1', '2', '旧', '親'].sort());
  });

  for (const colorScheme of ['light', 'dark']) await run(`表示 ${colorScheme}`, async (ctx) => {
    for (const w of [360, 1000]) {
      const p = await at(await ctx({ viewport: { width: w, height: 700 }, colorScheme }), FILE); const LONG = '長'.repeat(200);
      await load(p, [mk('p', { title: LONG, due: '2020-01-01', priority: 'high', memo: 'メモ' }), mk('z')]);
      await p.locator('button.split').first().click(); await p.fill('#split-lines', `${'x'.repeat(200)}\n子2`); await p.click('#split-form button[type=submit]');
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/tree-${w}-${colorScheme}.png`, fullPage: true });
      const g = await p.evaluate(() => {
        const [parent, child] = document.querySelectorAll('#list > li'); const left = (e) => e.querySelector('.title').getBoundingClientRect().left;
        const inside = [...document.querySelectorAll('#list > li')].every((li) => [...li.querySelectorAll('button')].every((b) => b.hidden || b.getBoundingClientRect().right <= li.getBoundingClientRect().right));
        return [left(child) - left(parent) >= 16, inside];
      });
      eq(`${w}px: 子は字下げされ、ボタンが行に収まり、横にはみ出さない`, [g, await overflow(p) <= 0], [[true, true], true]);
      const top = () => p.evaluate(() => document.querySelector('#list').getBoundingClientRect().top + scrollY); const y = await top();
      await status(p, 'x{200}').press('Shift+Enter'); await status(p, '長{200}').press('Enter'); await status(p, '子2').press('Shift+Enter'); await status(p, '子2').press('Shift+Enter');
      eq(`${w}px: 親も変わったことを知らせる一番長い文でも、一覧がずれない`, [await p.textContent('#message'), await top() - y], ['In-Progress にしました(親も In-Progress)。', 0]);
      await key(p, '子2', 'Shift+Enter');
      await key(p, '子2', 'Enter'); await filter(p, 'inprogress');
      const h = await p.evaluate(() => {
        const lum = (v) => { const [x, y, z] = v.match(/[\d.]+/g).map((n) => { n /= 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * x + 0.7152 * y + 0.0722 * z; };
        const e = document.querySelector('p.parent'); const [x, y] = [lum(getComputedStyle(e).color), lum(getComputedStyle(document.querySelector('#list')).backgroundColor)];
        return [e.getBoundingClientRect().height < 30, (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) >= 4.5];
      });
      eq(`${w}px: 親の名前は1行に収まり、4.5:1 以上で、横にはみ出さない`, [h, await overflow(p) <= 0], [[true, true], true]);
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/orphan-${w}-${colorScheme}.png`, fullPage: true });
    }
  });

  finish();
});
