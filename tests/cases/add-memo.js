// 追加の入力画面のメモ(#39)。保存と表示、空白だけ、Enter、追加後の初期化、下書き、JSON、画面の表示、旧版 1.3.0 との同時使用と更新
const { FILE, VERSION, oldVersion, main } = require('../lib/support');
const { start } = require('../lib/harness');

main(async () => {
  const { eq, install, open, reload, shut, settle, idb, dump, titles, row, edit, importText, overflow, run, openAdd, inAdd, finish } = await start();
  const V130 = oldVersion('1.3.0');
  const at = (c, f, o) => { install(f); return open(c, o); };
  const MEMO = '1行目\n2行目 <b>タグ</b>\n\n4行目';
  const memoOf = async (p, t) => (await dump(p)).todos.find((x) => x.title === t)?.memo;
  const draft = async (c) => JSON.parse((await idb(c, {})).doc).cells['draft:add']?.v ?? null;
  const submit = (p) => inAdd(p, () => p.click('#add-form button[type=submit]'));
  const addMemo = (p, t, m) => inAdd(p, async () => { await p.fill('#add-title', t); await p.fill('#add-memo', m); await p.click('#add-form button[type=submit]'); });

  await run('メモ付きで追加', async (ctx) => {
    const c = await ctx(); const p = await at(c, FILE);
    await addMemo(p, 'A', MEMO);
    eq('メモがそのまま(複数行、空行、タグ風の文字も)保存される', await memoOf(p, 'A'), MEMO);
    eq('行にメモが改行つきで表示され、タグとして解釈されない', await row(p, 'A').locator('.memo').evaluate((e) => [e.hidden, e.textContent, e.querySelectorAll('b').length, getComputedStyle(e).whiteSpace]), [false, MEMO, 0, 'pre-wrap']);
    await addMemo(p, 'B', '  前後に空白  ');
    eq('空白以外を含むメモは、編集画面と同じく前後の空白も保つ', await memoOf(p, 'B'), '  前後に空白  ');
    await addMemo(p, 'C', ' \n\u3000\t ');
    eq('空白だけのメモは空文字で保存され、行に表示しない', [await memoOf(p, 'C'), await row(p, 'C').locator('.memo').evaluate((e) => e.hidden)], ['', true]);
    await addMemo(p, 'D', '');
    eq('メモなしは空文字', await memoOf(p, 'D'), '');
    await settle(p); await reload(p);
    eq('再読み込みしても残る', [await memoOf(p, 'A'), await memoOf(p, 'B'), await memoOf(p, 'C')], [MEMO, '  前後に空白  ', '']);
    await edit(p, 'A', async (f) => { eq('編集画面にも追加時のメモが入っている', await f.locator('textarea').inputValue(), MEMO); });
  });

  await run('Enter とキーボード', async (ctx) => {
    const c = await ctx(); const p = await at(c, FILE);
    await openAdd(p); await p.fill('#add-title', 'K');
    // タイトル欄から Tab で、期限、優先度、カテゴリ(なければ飛ばす)の次にメモ欄へ移る
    const path = []; for (let i = 0; i < 6; i++) { await p.keyboard.press('Tab'); path.push(await p.evaluate(() => document.activeElement.id || document.activeElement.tagName)); if (path.at(-1) === 'add-memo') break; }
    eq('Tab だけでメモ欄に移れる', path.at(-1), 'add-memo');
    await p.keyboard.type('一行目'); await p.keyboard.press('Enter'); await p.keyboard.type('二行目'); await p.keyboard.press('Shift+Enter'); await p.keyboard.type('三行目');
    eq('メモ欄の Enter は改行になり、追加されず、画面も開いたまま', [await p.inputValue('#add-memo'), await titles(p), await p.evaluate(() => document.querySelector('#add-dialog').open)], ['一行目\n二行目\n三行目', [], true]);
    await p.keyboard.press('Tab');
    eq('次の Tab で「キャンセル」「追加」のボタンに移る', await p.evaluate(() => document.activeElement.tagName), 'BUTTON');
    for (let i = 0; i < 3 && !await p.evaluate(() => document.activeElement.type === 'submit'); i++) await p.keyboard.press('Tab');
    await p.keyboard.press('Enter');
    eq('キーボードだけで「追加」を押すと、メモ付きで追加される', [await titles(p), await memoOf(p, 'K')], [['K'], '一行目\n二行目\n三行目']);
    await openAdd(p);
    eq('追加後は、開き直してもメモ欄が空', [await p.inputValue('#add-memo'), await p.inputValue('#add-title')], ['', '']);
    await p.fill('#add-title', 'L'); await p.press('#add-title', 'Enter');
    eq('メモが空のとき、タイトル欄の Enter では従来どおり追加される', [await titles(p), await memoOf(p, 'L')], [['K', 'L'], '']);
    await openAdd(p); await p.fill('#add-memo', '入力中'); await p.fill('#add-title', ''); await p.press('#add-memo', 'Enter');
    eq('タイトルが空でメモ欄で Enter を押しても、エラーにならず改行になるだけ', [await p.inputValue('#add-memo'), await p.textContent('#add-error'), await titles(p)], ['入力中\n', '', ['K', 'L']]);
    await p.click('#add-form button[type=submit]');
    eq('タイトルが空のまま「追加」を押すと、エラーを出し、メモは消えない', [(await p.textContent('#add-error')) !== '', await p.inputValue('#add-memo'), await titles(p)], [true, '入力中\n', ['K', 'L']]);
  });

  await run('下書き', async (ctx) => {
    const c = await ctx(); let p = await at(c, FILE);
    await openAdd(p); await p.fill('#add-title', 'ド'); await p.fill('#add-memo', MEMO); await p.waitForTimeout(600);
    eq('メモを含む下書きが保存される', (await draft(c))?.memo, MEMO);
    await shut(p); p = await at(c, FILE);
    eq('開き直すと、メモも復元される(自動では開かない)', [await p.inputValue('#add-memo'), await p.inputValue('#add-title'), await p.evaluate(() => document.querySelector('#add-dialog').open)], [MEMO, 'ド', false]);
    await openAdd(p); await p.fill('#add-memo', 'x'); await p.waitForTimeout(600); await reload(p);
    eq('再読み込みでも最新のメモが復元される', await p.inputValue('#add-memo'), 'x');
    await openAdd(p); await p.fill('#add-title', ''); await p.fill('#add-memo', MEMO); await p.waitForTimeout(600); await shut(p); p = await at(c, FILE);
    eq('メモだけの入力(タイトルなし)も復元される', [await p.inputValue('#add-title'), await p.inputValue('#add-memo'), (await p.textContent('#message')).includes('復元')], ['', MEMO, true]);
    await openAdd(p); await p.fill('#add-memo', ''); await p.waitForTimeout(600); await shut(p); p = await at(c, FILE);
    eq('メモを消して他が初期値なら、下書きは残らない', [await draft(c), await p.inputValue('#add-memo')], [null, '']);
    await openAdd(p); await p.fill('#add-title', 'タ'); await p.waitForTimeout(600);
    const d = await draft(c);
    eq('メモが空の下書きは、従来と同じ形(memo の項目がない)', [Object.keys(d).sort(), d.title, d.priority, d.categories], [['categories', 'dueDefault', 'due', 'priority', 'title'].sort(), 'タ', 'mid', []]);
    await p.fill('#add-memo', 'm'); await p.press('#add-title', 'Enter'); await settle(p);
    await p.click('#add-open'); await p.fill('#add-title', 'ま'); await p.fill('#add-memo', 'm2'); await p.press('#add-title', 'Enter'); await p.waitForTimeout(600); await shut(p); p = await at(c, FILE);
    eq('追加した後は、メモの下書きが残らない', [await draft(c), await p.inputValue('#add-memo'), await p.textContent('#message')], [null, '', '']);
    // 旧版(1.3.0)が書いた、メモの項目がない下書きも復元できる
    const c2 = await ctx(); const o = await at(c2, V130); await openAdd(o); await o.fill('#add-title', '旧下書き'); await o.waitForTimeout(600); await shut(o);
    const n = await at(c2, FILE); eq('1.3.0 の下書きを復元でき、メモ欄は空', [await n.inputValue('#add-title'), await n.inputValue('#add-memo')], ['旧下書き', '']);
  });

  await run('JSON', async (ctx) => {
    const c = await ctx(); const p = await at(c, FILE);
    await addMemo(p, 'A', MEMO); await addMemo(p, 'B', '日本語のメモ https://example.com/ "引用" \\ \u{1F600}');
    const d = await dump(p); eq('書き出した JSON にメモが入る', d.todos.map((t) => [t.title, t.memo]).sort(), [['A', MEMO], ['B', '日本語のメモ https://example.com/ "引用" \\ \u{1F600}']]);
    const q = await at(await ctx(), FILE); await importText(q, d.text);
    eq('別のプロファイルに読み込んでも、メモが同じ', (await dump(q)).todos.map((t) => [t.title, t.memo]).sort(), d.todos.map((t) => [t.title, t.memo]).sort());
    await importText(p, d.text); eq('同じタブに読み込み直しても、メモは重複・欠落しない', [await titles(p), (await dump(p)).todos.map((t) => t.memo)], [['A', 'B'], d.todos.map((t) => t.memo)]);
    await settle(p); await reload(p); eq('読み込み後に再読み込みしても残る', (await dump(p)).todos.map((t) => t.memo), d.todos.map((t) => t.memo));
  });

  for (const colorScheme of ['light', 'dark']) await run(`表示 ${colorScheme}`, async (ctx) => {
    for (const [w, h] of [[360, 640], [360, 300], [1000, 700]]) {
      const c = await ctx({ viewport: { width: w, height: h }, colorScheme }); const p = await at(c, FILE); await openAdd(p);
      await p.fill('#add-memo', 'x'.repeat(300) + '\nhttps://example.com/' + 'a'.repeat(200));
      const g = await p.evaluate(() => {
        const lum = (v) => { const [x, y, z] = v.match(/[\d.]+/g).map((n) => { n /= 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * x + 0.7152 * y + 0.0722 * z; };
        const cr = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        const d = document.querySelector('#add-dialog'), r = d.getBoundingClientRect(), m = document.querySelector('#add-memo'), mr = m.getBoundingClientRect(), label = document.querySelector('#add-memo').parentElement.querySelector('span');
        const dbg = lum(getComputedStyle(d).backgroundColor), mbg = lum(getComputedStyle(m).backgroundColor);
        return { label: cr(lum(getComputedStyle(label).color), dbg), memo: cr(lum(getComputedStyle(m).color), mbg), inside: mr.left >= r.left - 0.5 && mr.right <= r.right + 0.5, sx: d.scrollWidth - d.clientWidth, wide: document.documentElement.scrollWidth - innerWidth, hasLabel: label.textContent, labelled: m.labels.length, border: getComputedStyle(m).borderTopColor, mbg: getComputedStyle(m).backgroundColor };
      });
      const tag = `${w}x${h} ${colorScheme}`;
      eq(`${tag}: ラベルは「メモ」で、欄と結び付いている`, [g.hasLabel, g.labelled], ['メモ', 1]);
      eq(`${tag}: メモ欄がダイアログからはみ出さず、横スクロールもない`, [g.inside, g.sx <= 0, g.wide <= 0], [true, true, true]);
      eq(`${tag}: ラベル(${g.label.toFixed(2)})とメモ欄の文字(${g.memo.toFixed(2)})のコントラスト比が 4.5:1 以上`, [g.label >= 4.5, g.memo >= 4.5], [true, true]);
      await p.click('#add-title'); await p.keyboard.type('長い'); await p.click('#add-form button[type=submit]', { force: false }).catch(async () => { await p.locator('#add-form button[type=submit]').scrollIntoViewIfNeeded(); await p.click('#add-form button[type=submit]'); });
      await settle(p);
      eq(`${tag}: 長いメモを追加した後も、一覧が横にはみ出さない`, [await overflow(p), await row(p, '長い').count()], [0, 1]);
    }
  });

  await run('旧版 1.3.0 との同時使用と更新', async (ctx) => {
    const c = await ctx(); const o = await at(c, V130); await settle(o); const n = await at(c, FILE);
    await addMemo(n, 'N', MEMO);
    await o.locator('#add-open').click(); await o.fill('#add-title', 'O'); await o.press('#add-title', 'Enter'); await settle(o);
    await o.waitForFunction(() => [...document.querySelectorAll('#list .title')].some((e) => e.textContent === 'N'), null, { timeout: 5000 }).catch(() => {});
    eq('新版で追加したメモ付きの TODO が、1.3.0 のタブにも現れる(通知経由)', [await titles(o), await memoOf(o, 'N')], [['N', 'O'], MEMO]);
    await edit(o, 'O', async (f) => { await f.locator('textarea').fill('旧メモ'); });
    await settle(o); await settle(n);
    eq('1.3.0 のタブで保存した後も、新版のタブのメモが残る', [await titles(n), await memoOf(n, 'N'), await memoOf(n, 'O')], [['N', 'O'], MEMO, '旧メモ']);
    for (const newLast of [true, false]) {
      const c1 = await ctx(); const o1 = await at(c1, V130); const n1 = await at(c1, FILE);
      await addMemo(n1, 'N', MEMO); await o1.locator('#add-open').click(); await o1.fill('#add-title', 'O'); await o1.press('#add-title', 'Enter'); await settle(o1); await settle(n1);
      await shut(newLast ? o1 : n1); await shut(newLast ? n1 : o1); const q = await at(c1, FILE);
      eq(`${newLast ? VERSION : '1.3.0'} を最後に閉じて開き直しても、メモが残る`, [await titles(q), await memoOf(q, 'N')], [['N', 'O'], MEMO]);
    }
    // 1.3.0 のタブを開き直して、状態を変える
    const c2 = await ctx(); const o2 = await at(c2, V130); const n2 = await at(c2, FILE);
    await addMemo(n2, 'M', 'メモ');
    await o2.reload(); await o2.waitForSelector('#main:not([hidden])');
    eq('1.3.0 のタブを開き直すと、メモ付きの TODO が見える', [await titles(o2), await memoOf(o2, 'M')], [['M'], 'メモ']);
    await o2.evaluate(() => document.querySelector('#list .status').click()); await settle(o2); await settle(n2);
    eq('1.3.0 で状態を変えても、メモは残る', await memoOf(n2, 'M'), 'メモ');
    // 1.3.0 のデータから更新
    const c3 = await ctx(); let p = await at(c3, V130);
    await p.locator('#add-open').click(); await p.fill('#add-title', 'S'); await p.press('#add-title', 'Enter');
    await edit(p, 'S', async (f) => { await f.locator('textarea').fill('旧メモ\n2行'); }); await settle(p); const before = await dump(p); await shut(p);
    p = await at(c3, FILE);
    eq(`1.3.0→${VERSION}: 全項目とメモが同じ`, [(await dump(p)).todos, await titles(p)], [before.todos, ['S']]);
    await addMemo(p, 'T', '新メモ'); await settle(p); await shut(p);
    p = await at(c3, V130); eq(`${VERSION} で追加したメモ付きの TODO を 1.3.0 で開ける`, [await titles(p), await memoOf(p, 'T'), await memoOf(p, 'S')], [['S', 'T'], '新メモ', '旧メモ\n2行']);
  });

  finish();
});
