// 追加欄の期限の初期値(翌日)。時計を固定して進め、下書き、2つのタブ、旧版からの更新も確認する
const fs = require('fs'), path = require('path');
const { FILE, VERSION, launch, dirUrl, tempDir, OLDEST, oldVersion, eq, ok, main, inAdd, fillAdd, submitAdd, openEdit } = require('../lib/support');

main(async () => {
  const OLD_FILE = oldVersion(OLDEST);
  const dir = tempDir('due');
  const work = path.join(dir, 'index.html');        // 版を入れ替えても保存先が同じになるよう、同じ場所で開く
  const use = (f) => fs.copyFileSync(f, work);
  const url = `${await dirUrl(dir)}index.html`;
  const browser = await launch();
  const errors = [];
  const run = async (name, at, fn, timezoneId = 'Asia/Tokyo') => {
    use(FILE);
    const c = await browser.newContext({ timezoneId }); c.setDefaultTimeout(5000); c.downloads = [];
    c.on('page', (p) => { p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); }); p.on('download', (d) => c.downloads.push(d)); });
    try { await c.clock.install({ time: new Date(at) }); await fn(c); } catch (e) { ok(`${name}: 途中で止まらない`, false, String(e.message).split('\n')[0]); }
    await c.close();
  };
  const open = async (c) => { const p = await c.newPage(); await p.goto(url); await p.waitForSelector('#main:not([hidden])'); return p; };
  const shut = async (p) => { const d = p.waitForEvent('close'); await p.close({ runBeforeUnload: true }); await d; };
  const again = async (c, p) => { await shut(p); return open(c); };
  const due = (p) => p.inputValue('#add-due');
  const say = (p) => p.textContent('#message');
  const saved = (p) => p.waitForTimeout(600);
  const add = async (p, t) => { await fillAdd(p, '#add-title', t); await submitAdd(p); };
  const doc = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('local-todo:data')));
  const dues = async (p) => Object.fromEntries((await doc(p)).todos.map((t) => [t.title, t.due]));
  const draft = async (p) => (await doc(p)).cells['draft:add']?.v ?? null;

  // ---- 日付の計算 ----
  for (const [name, at, want, tz] of [
    ['通常の日', '2026-12-24T12:00:00+09:00', '2026-12-25'],
    ['UTC では前日になる朝', '2026-12-24T08:00:00+09:00', '2026-12-25'],
    ['深夜 23:59', '2026-12-24T23:59:00+09:00', '2026-12-25'],
    ['月末', '2026-04-30T12:00:00+09:00', '2026-05-01'],
    ['年末', '2026-12-31T12:00:00+09:00', '2027-01-01'],
    ['うるう年の2月28日', '2028-02-28T12:00:00+09:00', '2028-02-29'],
    ['うるう日', '2028-02-29T12:00:00+09:00', '2028-03-01'],
    ['平年の2月28日', '2027-02-28T12:00:00+09:00', '2027-03-01'],
    ['夏時間の開始前夜(NY)', '2027-03-13T23:30:00-05:00', '2027-03-14', 'America/New_York'],
    ['夏時間の開始日 0:30(NY)', '2027-03-14T00:30:00-05:00', '2027-03-15', 'America/New_York'],
    ['夏時間の終了日 0:30(NY)', '2027-11-07T00:30:00-04:00', '2027-11-08', 'America/New_York'],
    ['夏時間の終了日 23:30(NY)', '2027-11-07T23:30:00-05:00', '2027-11-08', 'America/New_York'],
    ['0時が存在しない日の前夜(サンティアゴ)', '2027-09-04T23:30:00-04:00', '2027-09-05', 'America/Santiago'],
    ['0時が存在しない日の前日 0:30(サンティアゴ)', '2027-09-04T00:30:00-04:00', '2027-09-05', 'America/Santiago'],
  ]) await run(name, at, async (c) => { const p = await open(c); eq(`翌日: ${name}`, await due(p), want); }, tz);

  const DAY = '2026-12-24T12:00:00+09:00', NEXT = '2026-12-25', DAY2 = '2026-12-26T12:00:00+09:00', NEXT2 = '2026-12-27';

  // ---- 追加 ----
  await run('追加', DAY, async (c) => {
    const p = await open(c);
    await add(p, '初期値'); const first = await due(p);
    await fillAdd(p, '#add-due', '2027-03-04'); await add(p, '指定'); const second = await due(p);
    await fillAdd(p, '#add-due', ''); await add(p, 'なし'); const third = await due(p); await saved(p);
    const got = await dues(p);
    eq('初期値・指定・期限なしで追加できる', [got.初期値, got.指定, got.なし], [NEXT, '2027-03-04', '']);
    eq('追加した後は翌日に戻る', [first, second, third], [NEXT, NEXT, NEXT]);
    eq('追加した後に下書きは残らない', await draft(p), null);
    const q = await again(c, p); eq('追加後に開き直しても通知なし', [await say(q), await due(q)], ['', NEXT]);
  });

  // ---- 下書き ----
  await run('何もしない', DAY, async (c) => {
    let p = await open(c); await inAdd(p, () => p.focus('#add-due')); await saved(p); const none = await draft(p);
    p = await again(c, p); eq('初期値だけでは下書きも通知もない', [none, await draft(p), await say(p), await due(p)], [null, null, '', NEXT]);
    await fillAdd(p, '#add-title', 'x'); await saved(p); const some = await draft(p); await fillAdd(p, '#add-title', ''); await saved(p);
    eq('入力して消せば下書きも消える', [some?.dueDefault, await draft(p)], [true, null]);
  });
  for (const [name, input] of [
    ['タイトル', (p) => fillAdd(p, '#add-title', '途中')],
    ['優先度', (p) => inAdd(p, () => p.selectOption('#add-priority', 'high'))],
  ]) await run(`${name}だけ入力`, DAY, async (c) => {
    let p = await open(c); await input(p); p = await again(c, p); const same = await due(p); await shut(p);
    await c.clock.setSystemTime(new Date(DAY2)); p = await open(c);
    eq(`${name}だけ入力し期限は初期値のままなら、開き直した日の翌日`, [same, await due(p), (await say(p)).includes('復元')], [NEXT, NEXT2, true]);
    p = await again(c, p); eq(`${name}だけ入力: 復元しただけで閉じても初期値のまま`, [await due(p), (await draft(p))?.dueDefault], [NEXT2, true]);
  });
  for (const [name, value] of [['別の日', '2027-03-04'], ['翌日と同じ日', NEXT], ['消した状態', '']]) {
    for (const title of ['途中', '']) await run(`${name}・${title}`, DAY, async (c) => {
      const tag = `${name}(タイトル${title ? 'あり' : 'なし'})`;
      let p = await open(c); if (title) await fillAdd(p, '#add-title', title);
      if (value === NEXT) await fillAdd(p, '#add-due', '2027-01-01');
      await fillAdd(p, '#add-due', value); await shut(p);
      await c.clock.setSystemTime(new Date(DAY2)); p = await open(c);
      eq(`${tag}: そのまま復元する`, [await due(p), await p.inputValue('#add-title'), (await say(p)).includes('復元')], [value, title, true]);
      await c.clock.setSystemTime(new Date('2026-12-27T12:00:00+09:00')); await c.clock.runFor(31000);
      eq(`${tag}: 日付が変わっても変えない`, await due(p), value);
      await add(p, '確定'); await saved(p);
      eq(`${tag}: その期限で追加し、欄は翌日に戻る`, [(await dues(p)).確定, await due(p)], [value, '2026-12-28']);
    });
  }
  await run('キーボードで期限を変える', DAY, async (c) => {
    let p = await open(c); await inAdd(p, async () => { await p.focus('#add-due'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowDown'); }); const v = await due(p);
    await shut(p); await c.clock.setSystemTime(new Date(DAY2)); p = await open(c);
    eq('キー操作で翌日に選び直した日付も、選んだ日付として復元する', [v, await due(p)], [NEXT, NEXT]);
    await inAdd(p, async () => { await p.focus('#add-due'); await p.keyboard.press('Delete'); }); await saved(p);
    const d = await draft(p); eq('キー操作で一部を消した状態も、初期値に戻さず下書きに残る', [await due(p), d?.due, d?.dueDefault], ['', '', undefined]);
  });

  // ---- 開いたまま日付が変わる ----
  await run('日付が変わる', '2026-12-31T23:59:50+09:00', async (c) => {
    const p = await open(c); await fillAdd(p, '#add-title', '途中'); await saved(p); const before = [await due(p), JSON.stringify(await draft(p))];
    await c.clock.runFor(40000); await saved(p);
    eq('開いたまま日付が変わると新しい翌日になり、入力と下書きは変わらない', [before[0], await due(p), await p.inputValue('#add-title'), JSON.stringify(await draft(p)) === before[1]], ['2027-01-01', '2027-01-02', '途中', true]);
  });
  await run('日付が変わった直後の追加', '2026-12-31T23:59:50+09:00', async (c) => {
    const p = await open(c); await fillAdd(p, '#add-title', '直後'); await c.clock.setSystemTime(new Date('2027-01-01T00:00:01+09:00')); await submitAdd(p); await saved(p);
    eq('表示の更新より先に追加しても、追加した日の翌日になる', [(await dues(p)).直後, await due(p)], ['2027-01-02', '2027-01-02']);
  });
  await run('一覧だけ先に更新', '2026-12-31T23:59:50+09:00', async (c) => {
    const p = await open(c); await c.clock.setSystemTime(new Date('2027-01-01T00:00:01+09:00')); await p.selectOption('#sort', 'due'); await c.clock.runFor(31000);
    eq('日付が変わった後に一覧が先に描き直されても、初期値を更新する', await due(p), '2027-01-02');
  });

  // ---- 2つのタブ ----
  await run('2つのタブ・同じ下書き', DAY, async (c) => {
    const a = await open(c); await fillAdd(a, '#add-title', 'abc'); await fillAdd(a, '#add-due', '2027-03-04'); await saved(a);
    const b = await open(c); const got = await due(b); await fillAdd(a, '#add-title', 'abcdef'); await saved(a); await submitAdd(a); await saved(b);
    eq('別タブの追加で空に戻るときも翌日に戻る', [got, await b.inputValue('#add-title'), await due(b), await draft(b)], ['2027-03-04', '', NEXT, null]);
    await shut(a); const d = await again(c, b); eq('開き直しても復元なし', [await say(d), await due(d)], ['', NEXT]);
  });
  await run('2つのタブ・別の内容', DAY, async (c) => {
    const a = await open(c), b = await open(c); await fillAdd(a, '#add-title', 'A'); await fillAdd(a, '#add-due', ''); await saved(a);
    await fillAdd(b, '#add-title', 'B'); await saved(b); await submitAdd(b); await saved(a);
    eq('別の内容なら、期限を消した状態も残る', [await a.inputValue('#add-title'), await due(a), await due(b)], ['A', '', NEXT]);
    await shut(b); const d = await again(c, a); eq('残した入力を復元できる', [await d.inputValue('#add-title'), await due(d)], ['A', '']);
  });

  // ---- 旧版からの更新 ----
  for (const [name, title, value] of [['期限が空', '旧下書き', ''], ['期限あり', '旧下書き', '2027-03-04'], ['期限だけ', '', '2027-03-04']]) await run(`${OLDEST}・${name}`, DAY, async (c) => {
    use(OLD_FILE); let p = await open(c); await add(p, '旧TODO'); if (title) await fillAdd(p, '#add-title', title); await fillAdd(p, '#add-due', value); await saved(p); await shut(p);
    use(FILE); p = await open(c); await saved(p);
    eq(`${OLDEST} の下書き(${name})を保存どおりに復元し、TODO も変えない`, [await p.inputValue('#add-title'), await due(p), await dues(p)], [title, value, { 旧TODO: NEXT }]);
    const file = c.downloads[0] && JSON.parse(fs.readFileSync(await c.downloads[0].path(), 'utf8'));
    eq(`${OLDEST} からの更新(${name})で1回だけ自動で書き出す`, [c.downloads.length, c.downloads[0]?.suggestedFilename().startsWith(`todo-backup-before-update-${VERSION}-`), file?.todos.map((t) => [t.title, t.due])], [1, true, [['旧TODO', NEXT]]]);
    p = await again(c, p); await saved(p); eq(`更新後に開き直しても書き出さず、下書きも同じ(${name})`, [c.downloads.length, await p.inputValue('#add-title'), await due(p)], [1, title, value]);
  });

  // ---- 編集と読み込み ----
  await run('編集と読み込み', DAY, async (c) => {
    const p = await open(c); p.on('dialog', (d) => d.accept());
    const item = { id: 'i', title: '期限なし', due: '', priority: 'mid', memo: '', done: false, createdAt: 1 };
    await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, todos: [item] })) }); await p.waitForSelector('.item'); await saved(p);
    eq('読み込んだ期限なしの TODO はそのまま', await dues(p), { 期限なし: '' });
    await openEdit(p.locator('[aria-label="編集: 期限なし"]')); const shown = await p.inputValue('.edit input[type=date]'); await p.fill('.edit textarea', 'メモ'); await p.locator('.edit button[type=submit]').click(); await saved(p);
    eq('編集フォームは期限を補わず、保存しても空のまま', [shown, await dues(p), await due(p)], ['', { 期限なし: '' }, NEXT]);
  });

  ok('コンソールとページのエラーなし', errors.length === 0, errors.join(' | '));
});
