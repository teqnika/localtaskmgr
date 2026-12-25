// 期限の初期値、n キー、状態ボタン、リンク、JSON と、旧版のタブとの同時使用
const { FILE, VERSION, oldVersion, main } = require('../lib/support');
const { mk, old, pack, start } = require('../lib/harness');
const CYCLES = 40;

main(async () => {
  const { eq, install, ready, open, reload, shut, settle, idb, dump, titles, row, setDone, btn, add, edit, manage, addCat, importText, overflow, notice, deaf, run, external, finish } = await start();

  const V10 = oldVersion('1.0'), V11 = oldVersion('1.1.0'), ST = ['open', 'inprogress', 'close'];
  const at = (c, f, o) => { install(f); return open(c, o); };
  const sb = (p, t) => row(p, t).locator('.view > button.status');
  const st = async (p) => Object.fromEntries((await dump(p)).todos.map((t) => [t.title, t.status]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  const setSt = async (p, t, want) => { for (let i = 0; i < 3 && await sb(p, t).getAttribute('data-status') !== want; i++) await sb(p, t).click(); };
  const lsAll = (p) => p.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  const draftAdd = async (c) => JSON.parse((await idb(c, {})).doc).cells['draft:add']?.v ?? null;
  const due = (p) => p.inputValue('#add-due');
  const seed3 = async (c, f = FILE) => { const p = await at(c, f); for (const t of ['A', 'B', 'C']) await add(p, t); await settle(p); return p; };

  await run('1 期限の初期値', async (ctx) => {
    for (const [tz, iso, want] of [['Asia/Tokyo', '2026-12-24T14:59:00Z', '2026-12-25'], ['Asia/Tokyo', '2026-12-24T15:01:00Z', '2026-12-26'], ['America/Los_Angeles', '2026-12-25T07:59:00Z', '2026-12-25'], ['America/Los_Angeles', '2026-12-31T20:00:00Z', '2027-01-01'], ['Asia/Tokyo', '2028-02-28T03:00:00Z', '2028-02-29'], ['Asia/Tokyo', '2027-02-28T03:00:00Z', '2027-03-01'], ['America/Los_Angeles', '2027-03-14T07:30:00Z', '2027-03-14'], ['America/Los_Angeles', '2027-11-07T07:30:00Z', '2027-11-08'], ['America/Santiago', '2026-09-05T15:00:00Z', '2026-09-06']]) { const c = await ctx({ timezoneId: tz }); const p = await at(c, FILE, { time: new Date(iso) }); eq(`${tz} ${iso}`, await due(p), want); }
    const T = '2026-12-24T14:58:00Z'; const c = await ctx(); let p = await at(c, FILE, { time: new Date(T) });
    await add(p, '既定'); eq('そのまま追加すると翌日が期限・追加後も翌日', [(await dump(p)).todos[0].due, await due(p)], ['2026-12-25', '2026-12-25']);
    await p.clock.runFor(180000); eq('開いたまま0時を越えると新しい翌日', await due(p), '2026-12-26'); await settle(p); await shut(p); eq('それだけでは下書きを作らない', await draftAdd(c), null);
    const reopen = async (iso) => { await shut(p); p = await at(c, FILE, { time: new Date(iso) }); };
    p = await at(c, FILE, { time: new Date(T) }); await p.fill('#add-due', ''); await add(p, '期限なし'); eq('消すと期限なし・次は初期値に戻る', [(await dump(p)).todos.find((t) => t.title === '期限なし').due, await due(p)], ['', '2026-12-25']);
    await p.fill('#add-due', '2026-12-25'); await p.waitForTimeout(100); await p.fill('#add-due', '2026-12-27'); await p.clock.runFor(180000); eq('選んだ日付は日付が変わっても変わらない', await due(p), '2026-12-27');
    await reopen('2026-12-26T03:00:00Z'); eq('選んだ日付は翌日以降の復元でも変わらない', await due(p), '2026-12-27');
    await p.fill('#add-due', ''); await reopen('2026-12-27T03:00:00Z'); eq('消した状態も復元', await due(p), ''); await p.clock.runFor(86400000); eq('消した状態は日付が変わっても空', await due(p), ''); await p.fill('#add-title', 'x'); await p.click('#add-form button[type=submit]');
    await reopen('2026-12-27T03:00:00Z'); await p.fill('#add-title', '題名だけ'); await reopen('2026-12-30T03:00:00Z'); eq('題名だけの下書きは、復元した日の翌日になる', [await p.inputValue('#add-title'), await due(p)], ['題名だけ', '2026-12-31']);
    await p.fill('#add-title', ''); await reopen('2026-12-30T03:00:00Z'); eq('題名を消せば下書きも消える', [await due(p), await p.textContent('#message')], ['2026-12-31', '']); await shut(p); eq('(保存内容にも残らない)', await draftAdd(c), null);
    p = await at(c, FILE, { time: new Date('2026-12-30T14:58:00Z') }); await p.fill('#add-due', '2026-12-31'); await p.clock.runFor(180000); eq('翌日と同じ日付を自分で選んだ場合も変わらない', await due(p), '2026-12-31');
    { const c2 = await ctx(); const q = await at(c2, FILE, { time: new Date('2026-12-24T03:00:00Z') }); await q.focus('#add-due'); await q.keyboard.press('ArrowUp'); const v = await due(q); await q.clock.runFor(86400000); eq('キーボードで変えた日付も変わらない', [v !== '2026-12-25', await due(q) === v], [true, true]); }
    { const c2 = await ctx(); const a = await at(c2, V11); await a.fill('#add-title', '旧下書き'); await a.waitForTimeout(500); await shut(a); const b = await at(c2, FILE); eq('1.1.0 の期限なしの下書きは期限なしのまま', [await b.inputValue('#add-title'), await due(b)], ['旧下書き', '']); }
  });

  await run('2 n キー', async (ctx) => {
    const c = await ctx({ viewport: { width: 1000, height: 500 } }); const p = await at(c, FILE); await addCat(p, 'K'); for (let i = 0; i < 12; i++) await add(p, 'T' + i); await p.reload(); await ready(p); await manage(p);
    const foc = () => p.evaluate(() => document.activeElement.id); const off = async (s) => { await p.evaluate(() => { document.activeElement.blur(); }); if (s) await p.locator(s).first().focus(); };
    await off(); await p.evaluate(() => scrollTo(0, 1e6)); await p.keyboard.press('n'); eq('n で移動・文字は入らない・見える位置', [await foc(), await p.inputValue('#add-title'), await p.evaluate(() => { const r = document.querySelector('#add-title').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })], ['add-title', '', true]);
    for (const [n, s] of [['状態ボタン', '#list .status'], ['削除ボタン', '#list .delete'], ['絞り込み', 'input[name=filter]'], ['カテゴリの選択', '#add-categories input']]) { await off(s); await p.keyboard.press('n'); eq(`${n}にフォーカスがあっても動く`, await foc(), 'add-title'); }
    for (const m of ['Control', 'Alt', 'Meta', 'Control+Shift']) { await off('#list .status'); await p.evaluate(() => { window.__prev = null; addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'n') window.__prev = e.defaultPrevented; }, { once: true }); }); if (m === 'Alt') await p.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', altKey: true, bubbles: true, cancelable: true }))); else await p.evaluate((m) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', ctrlKey: m.includes('Control'), metaKey: m === 'Meta', shiftKey: m.includes('Shift'), bubbles: true, cancelable: true })), m); eq(`${m}+n では動かない`, [await foc() === 'add-title', await p.evaluate(() => window.__prev)], [false, false]); }
    await btn(p.locator('#list > li').first(), '編集').click(); await manage(p);
    for (const [n, s, v] of [['タイトル', '#add-title', 1], ['検索', '#search', 1], ['カテゴリ名', '#category-name', 1], ['メモ', '#list form textarea', 1], ['編集中のタイトル', '#list form input[type=text]', 1], ['期限', '#add-due', 0], ['並び順', '#sort', 0]]) { await off(); const l = p.locator(s); if (v) await l.fill(''); await l.focus(); await p.keyboard.press('n'); eq(`入力中(${n})は移動しない`, [await l.evaluate((e) => e === document.activeElement), v ? await l.inputValue() : ''], [true, v ? 'n' : '']); }
    await off('#list .status'); eq('IME 変換中は動かない', await p.evaluate(() => { const a = document.activeElement; const k = (o) => a.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', bubbles: true, cancelable: true, ...o })); k({ isComposing: true }); const r = [document.activeElement === a]; document.dispatchEvent(new CompositionEvent('compositionstart')); k({}); r.push(document.activeElement === a); document.dispatchEvent(new CompositionEvent('compositionend')); return r; }), [true, true]);
    await p.focus('#search'); await p.fill('#search', ''); const cdp = await c.newCDPSession(p); await cdp.send('Input.imeSetComposition', { text: 'ん', selectionStart: 1, selectionEnd: 1 }); await p.keyboard.press('n'); eq('検索欄で実際に変換中でも移動しない', await foc(), 'search');
  });

  await run('3 削除ボタン', async (ctx) => {
    for (const [w, touch] of [[360, true], [1000, false]]) { const c = await ctx({ viewport: { width: w, height: 740 }, hasTouch: touch }); const p = await at(c, FILE); await addCat(p, 'K'); await add(p, 'A', ['K']);
      const g = await p.evaluate(() => { const b = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right }; }; return [['#list .actions'], ['#category-list .category-view']].map(([q]) => { const e = b(`${q} button:not(.delete)`), d = b(`${q} .delete`); return [d.w >= 24 && d.h >= 24, d.w * d.h < e.w * e.h, d.h < e.h, d.x - e.r >= 8, d.r <= innerWidth]; }); }); eq(`${w}px: 24px 以上・編集より小さい・間隔あり`, g, [[true, true, true, true, true], [true, true, true, true, true]]);
      eq(`${w}px: 横はみ出しなし`, await overflow(p), 0); await btn(row(p, 'A'), '削除').click(); eq(`${w}px: 押せて元に戻せる`, [(await titles(p)).length, (await p.click('#undo-button'), await titles(p)).length], [0, 1]); }
  });

  await run('4 状態ボタン', async (ctx) => {
    const c = await ctx(); let p = await seed3(c); const s = () => sb(p, 'A').getAttribute('data-status'); const seq = async (f, n = 3) => { const r = []; for (let i = 0; i < n; i++) { await f(); r.push(await s()); } return r; };
    eq('既定は open・チェックボックスなし', [await st(p), await p.locator('#list input[type=checkbox]').count()], [{ A: 'open', B: 'open', C: 'open' }, 0]);
    eq('左クリックで順行', await seq(() => sb(p, 'A').click()), ['inprogress', 'close', 'open']); eq('右クリックで逆行', await seq(() => sb(p, 'A').click({ button: 'right' })), ['close', 'inprogress', 'open']);
    for (const [k, want] of [['Space', ST.slice(1).concat('open')], ['Enter', ST.slice(1).concat('open')], ['Shift+Enter', ['close', 'inprogress', 'open']], ['Shift+Space', ['close', 'inprogress', 'open']]]) { await sb(p, 'A').focus(); eq(`${k} とフォーカス維持`, [await seq(() => p.keyboard.press(k)), await sb(p, 'A').evaluate((e) => e === document.activeElement)], [want, true]); }
    await sb(p, 'A').focus(); await p.keyboard.down('Enter'); await p.keyboard.down('Enter'); await p.keyboard.down('Enter'); await p.keyboard.up('Enter'); eq('押しっぱなしで進み続けない', await s(), 'inprogress'); await p.keyboard.press('Shift+Enter');
    await row(p, 'A').locator('.title').click(); await row(p, 'A').locator('.meta').click(); await row(p, 'A').click({ position: { x: 3, y: 3 } }); await row(p, 'A').locator('.title').click({ button: 'right' }); await sb(p, 'A').click({ button: 'middle' }); eq('タイトル・余白・右クリック・中クリックでは変わらない', await s(), 'open');
    eq('長押し等で contextmenu の後に click が届いても1段階', await sb(p, 'A').evaluate((e) => { e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); e.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); return e.dataset.status; }), 'close'); await sb(p, 'A').click(); eq('その後の左クリックは効く', await s(), 'open');
    await setSt(p, 'B', 'inprogress'); await setSt(p, 'C', 'close'); const f = async (v) => { await p.locator(`input[name=filter][value="${v}"]`).check({ force: true }); return titles(p); };
    eq('絞り込みの名前', (await p.locator('.segments span').allTextContents()), ['すべて', '未完了', 'open', 'inprogress', 'close']); eq('絞り込みの結果', [await f('all'), await f('open'), await f('status-open'), await f('inprogress'), await f('done')], [['A', 'B', 'C'], ['A', 'B'], ['A'], ['B'], ['C']]); eq('件数は open と inprogress', await p.textContent('#count'), '未完了 2件');
    await f('inprogress'); await reload(p); eq('絞り込みと状態の保持', [await titles(p), await st(p)], [['B'], { A: 'open', B: 'inprogress', C: 'close' }]); await f('all');
    await p.click('#clear-done'); eq('一括削除は close だけ', await titles(p), ['A', 'B']); await p.click('#undo-button'); await btn(row(p, 'B'), '削除').click(); await p.click('#undo-button'); await reload(p); eq('削除を元に戻すと状態も戻る', await st(p), { A: 'open', B: 'inprogress', C: 'close' });
    await edit(p, 'B', (x) => x.locator('textarea').fill('m')); await reload(p); eq('編集しても状態は変わらない', (await st(p)).B, 'inprogress');
    const y = await ctx(); const q = await seed3(y); const b = await sb(q, 'C').boundingBox(); for (let i = 0; i < 3; i++) await q.mouse.click(b.x + 10, b.y + 10); console.log('INFO 一番上の C を同じ位置で3連続左クリックした結果', JSON.stringify(await st(q)));
  });

  await run('5 リンク', async (ctx) => {
    const c = await ctx(); const opened = []; await c.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { opened.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: '<script>document.title=String(window.opener)+"|"+document.referrer</script>' }); }); const p = await at(c, FILE);
    const same = (...u) => u.map((x) => [x, x]); const T = [
      ['https://example.com/', same('https://example.com/')], ['見て https://example.com/a?b=1&c=2#d です', same('https://example.com/a?b=1&c=2#d')], ['http://a.example/x。http://b.example/y、', same('http://a.example/x', 'http://b.example/y')], ['HTTPS://Example.COM/A', [['HTTPS://Example.COM/A', 'https://example.com/A']]],
      ['(https://example.com/a_(b))', same('https://example.com/a_(b)')], ['https://example.com/a.', same('https://example.com/a')], ['「https://example.com/」', same('https://example.com/')], ['<https://example.com/>', same('https://example.com/')], ['https://example.com:8080/x', same('https://example.com:8080/x')], ['http://[::1]:80/a', [['http://[::1]:80/a', 'http://[::1]/a']]], ['https://example.com/日本', same('https://example.com/')], ['1行目\nhttps://example.com/q\n3行目', same('https://example.com/q')], ['https://example.com/@user', same('https://example.com/@user')], ['https://a.example/,https://b.example/', same('https://a.example/', 'https://b.example/')],
      ...['javascript:alert(1)', 'JaVaScRiPt://example.com/%0aalert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:x', 'file:///etc/passwd', 'ftp://example.com/', 'www.example.com', 'https://', 'http://?', 'https:/example.com', 'xhttps://example.com', 'https://google.com@evil.example/', 'https://user:pw@evil.example/', 'https://google.com%40x@evil.example', 'http://[bad', 'https://exa%00mple.com/', 'mailto:a@b.c', '//evil.example/', 'java\nscript:alert(1)'].map((x) => [x, []]),
      ['https://good.example\\@evil.example/', [['https://good.example', 'https://good.example/']]], ['https://good.example/"onmouseover="alert(1)', same('https://good.example/')], ["https://good.example/'onclick='x", same("https://good.example/'onclick='x")], ['https://good.example/<img src=x onerror=window.__xss=1>', same('https://good.example/')], ['https://good.example/?u=javascript:alert(1)', same('https://good.example/?u=javascript:alert(1)')], ['https://good.example/\u202Egpj.exe', same('https://good.example/')]];
    await importText(p, pack(T.map(([t], i) => mk('u' + String(i).padStart(3, '0'), { title: 'x', memo: t })))); const res = async () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#list > li')].map((l) => [l.dataset.id, { t: l.querySelector('.memo').textContent, a: [...l.querySelectorAll('.memo a')].map((a) => [a.textContent, a.getAttribute('href'), a.target, a.rel]) }]))); const r = await res();
    T.forEach(([t, want], i) => { const g = r['u' + String(i).padStart(3, '0')]; eq(JSON.stringify(t).slice(0, 70), [g.t, g.a], [t, want.map(([x, h]) => [x, h, '_blank', 'noopener noreferrer'])]); });
    for (const t of ['https://exampl%65.com/', 'https://google.com%2eevil.example/', 'http://3232235777/', 'https://good.example%E3%80%82evil.example/']) { await importText(p, pack([mk('enc', { title: t })])); console.log('INFO 表示と行き先', t, '→', JSON.stringify(await p.locator('#list > li[data-id=enc] .title a').evaluateAll((a) => a.map((x) => x.href)))); }
    // 無作為の組み合わせで、文字が変わらないことと行き先の性質を確かめる
    let x = 7; const rnd = (n) => (x = (x * 48271) % 2147483647) % n; const tok = ['http://', 'https://', 'HTTP://', 'a.example', 'evil.example', '@', ':', '/', '?', '#', '%40', '%2f', '%', '\\', '(', ')', '[', ']', ',', ';', '.', ' ', '\n', '"', "'", '<', '>', '&', 'javascript:', 'あ', '。', '\u202E', '\u0000', '80', '[::1]', '=', '\t'];
    const fuzz = Array.from({ length: 3000 }, (_, i) => mk('f' + i, { title: 'f', memo: 'q' + Array.from({ length: 2 + rnd(9) }, () => tok[rnd(tok.length)]).join('') })); await importText(p, pack(fuzz)); const m = new Map(fuzz.map((t) => [t.id, t.memo])); const out = await res();
    const bad = []; let links = 0; for (const [id, memo] of m) { const g = out[id]; if (g.t !== memo) bad.push(['文字', memo, g.t]); for (const [text, href] of g.a) { links++; const u = new URL(href); if (!/^https?:$/.test(u.protocol) || u.username || u.password || !memo.includes(text) || new URL(text).href !== href || !(text.toLowerCase().includes(u.hostname) || (/^https?:\/\/[\d.]+(?=[:/?#]|$)/i.test(text) && /^[\d.]+$/.test(u.hostname)))) bad.push(['行き先', text, href]); } } eq(`無作為 3000件(リンク ${links}本)で文字と行き先が一致`, bad.slice(0, 3), []); eq('リンクが十分ある', links > 100, true);
    eq('表示しただけでは通信しない・XSS なし', [opened, await p.evaluate(() => window.__xss ?? null)], [[], null]); external.length = 0;
    const l = p.locator('#list > li[data-id=u000] .memo a'); const sbf = await p.locator('#list > li[data-id=u000] .status').getAttribute('data-status'); await l.hover(); const [n] = await Promise.all([c.waitForEvent('page'), l.click()]); await n.waitForLoadState(); eq('押すと新しいタブで開き、opener と参照元を渡さない・状態は変わらない', [n.url(), await n.title(), await p.locator('#list > li[data-id=u000] .status').getAttribute('data-status'), sbf, opened.length], ['https://example.com/', 'null|', 'open', 'open', 1]); external.length = 0;
    const p2 = await at(await ctx({ viewport: { width: 360, height: 740 } }), FILE); await add(p2, 'https://example.com/' + 'a'.repeat(500)); eq('長い URL の 360px はみ出し(タイトルもリンク)', [await overflow(p2), await p2.locator('#list .title a').count()], [0, 1]);
    for (const [name, text] of [['短い URL 5000本', 'https://a.example/ '.repeat(5000)], ['区切りのない http:// 1.4万回', 'http://'.repeat(14000)], ['http://a の連結', 'http://a'.repeat(12000)], ['@ を含む連結', 'http://a@'.repeat(11000)], ['長い1本', 'https://a.example/' + 'a/'.repeat(50000)], ['閉じない括弧', 'https://a.example/' + '('.repeat(100000)], ['末尾の記号', 'https://a.example/' + '.'.repeat(100000)], ['カンマ連結', 'https://a.example/,'.repeat(5000)]]) { const c3 = await ctx(); c3.setDefaultTimeout(60000); const q = await at(c3, FILE); const t = Date.now(); await importText(q, pack([mk('p', { title: 'p', memo: text })])); await q.evaluate(() => document.body.offsetHeight); const a = Date.now() - t; const t2 = Date.now(); await q.locator('#list .status').click(); await q.evaluate(() => document.body.offsetHeight); console.log(`INFO ${name}(${text.length}文字): 表示 ${a}ms、状態変更 ${Date.now() - t2}ms、リンク ${await q.locator('#list a').count()}本`); eq(`${name}: 3秒未満`, a < 3000, true); }
  });

  await run('更新と状態', async (ctx) => {
    for (const [v, f] of [['1.0', V10], ['1.1.0', V11]]) {
      const c = await ctx(); let p = await at(c, f); await addCat(p, 'K'); for (const t of ['A', 'B', 'C', 'D']) await add(p, t, t < 'C' ? ['K'] : []); await setDone(row(p, 'B'), true); await setDone(row(p, 'D'), true); await setDone(row(p, 'D'), false); await btn(row(p, 'C'), '削除').click(); await p.locator('input[name=filter][value=done]').check({ force: true }); await settle(p); const before = await dump(p); await shut(p);
      p = await at(c, FILE); const d = await dump(p); eq(`${v}→${VERSION}: 全項目と状態`, [d.todos, d.categories, await titles(p)], [before.todos, before.categories, ['B']]); await p.locator('input[name=filter][value=all]').check({ force: true }); await setSt(p, 'A', 'inprogress'); await settle(p); await shut(p);
      p = await at(c, f); eq(`${v} に戻して開くと inprogress は未完了・データは残る`, [await titles(p), (await dump(p)).todos.find((t) => t.title === 'A').done], [['A', 'B', 'D'], false]); await edit(p, 'A', (x) => x.locator('input[type=text]').fill('A改')); await add(p, 'E'); await settle(p); await shut(p);
      p = await at(c, FILE); eq(`${v} で題名を変えた後も inprogress`, await st(p), { 'A改': 'inprogress', B: 'close', D: 'open', E: 'open' }); await shut(p); p = await at(c, f); await setDone(row(p, 'A改'), true); await settle(p); await shut(p); p = await at(c, FILE); eq(`${v} で完了にすると close`, (await st(p))['A改'], 'close'); await shut(p); p = await at(c, f); await setDone(row(p, 'A改'), false); await settle(p); await shut(p); p = await at(c, FILE); eq(`${v} で未完了に戻すと open(古い inprogress が復活しない)`, (await st(p))['A改'], 'open');
    }
  });

  await run('混在タブ', async (ctx) => {
    for (const [v, f] of [['1.0', V10], ['1.1.0', V11]]) for (const [lab, init, arg] of [['通知あり', undefined], ['通知なし', deaf, false], ['通知なし・localStorage 不可', deaf, true]]) for (const newLast of [true, false]) {
      const c = await ctx(); let s = await at(c, FILE); for (const t of ['A', 'B', 'C', 'D', 'E', 'F']) await add(s, t); await setSt(s, 'A', 'inprogress'); await setSt(s, 'F', 'inprogress'); await settle(s); await shut(s);
      const o = await at(c, f, { init, arg }), n = await at(c, FILE, { init, arg });
      await edit(o, 'A', (x) => x.locator('input[type=text]').fill('A旧')); await setSt(n, 'B', 'inprogress'); await edit(o, 'B', (x) => x.locator('textarea').fill('旧メモ')); await setSt(n, 'C', 'close'); await btn(row(o, 'D'), '削除').click(); await add(o, 'G'); await edit(n, 'E', (x) => x.locator('input[type=text]').fill('E新')); await setDone(row(o, 'F'), true); await btn(row(n, 'E新'), '削除').click(); await add(n, 'H'); await setSt(n, 'H', 'inprogress'); await add(o, 'I'); await settle(o);
      await shut(newLast ? o : n); await shut(newLast ? n : o); const want = { 'A旧': 'inprogress', B: 'inprogress', C: 'close', F: 'close', G: 'open', H: 'inprogress', I: 'open' };
      for (const ls of [undefined, {}]) { const q = await at(c, FILE, { ls }); const d = await dump(q); eq(`${v}+${VERSION} / ${lab} / ${newLast ? VERSION : v} を最後に閉じる${ls ? ' / localStorage 消去後' : ''}`, [await st(q), d.todos.find((t) => t.title === 'B').memo], [want, '旧メモ']); await settle(q); await shut(q); }
    }
    for (const [v, f] of [['1.1.0', V11]]) { const c = await ctx(); const n = await seed3(c); const o = await at(c, f); await setSt(n, 'A', 'inprogress'); await settle(o); await btn(row(o, 'A'), '削除').click(); await o.click('#undo-button'); await settle(o); console.log(`INFO inprogress を ${v} のタブで削除→元に戻すと`, (await st(n)).A); }
    const c = await ctx(); const a = await seed3(c), b = await at(c, FILE); await setSt(a, 'A', 'inprogress'); await b.waitForFunction(() => document.querySelector('#list [data-status=inprogress]')); await setSt(b, 'A', 'close'); await settle(a); await setSt(b, 'B', 'inprogress'); await settle(a); eq('1.2.0 同士は互いに反映', [await st(a), await st(b)], [{ A: 'close', B: 'inprogress', C: 'open' }, { A: 'close', B: 'inprogress', C: 'open' }]);
  });

  await run('片方の保存先', async (ctx) => {
    for (const from of ST) for (const to of ST.filter((x) => x !== from)) for (const loss of ['localStorage 空', 'localStorage 古い', 'IndexedDB 空', 'IndexedDB 古い']) {
      const c = await ctx(); let p = await at(c, FILE); await add(p, 'A'); await setSt(p, 'A', from); await settle(p); const oldLs = await lsAll(p); await shut(p); const oldDb = (await idb(c, {})).doc; p = await at(c, FILE); await setSt(p, 'A', to); await settle(p); const now = await lsAll(p); await shut(p);
      if (loss.startsWith('IndexedDB')) await idb(c, null); if (loss === 'IndexedDB 古い') await idb(c, { doc: oldDb }); p = await at(c, FILE, { ls: loss === 'localStorage 空' ? {} : loss === 'localStorage 古い' ? oldLs : now }); const x = await st(p); await settle(p); await reload(p); eq(`${from}→${to} / ${loss}`, [x, await st(p)], [{ A: to }, { A: to }]); await c.close(); }
  });

  await run('素早い切り替え', async (ctx) => {
    for (const how of ['キー', 'クリック', '再読み込み']) { const c = await ctx(); let p = await seed3(c), lost = 0; const want = { A: 0, B: 0, C: 0 };
      for (let i = 0; i < CYCLES; i++) { const t = 'ABC'[i % 3], n = 1 + (i * 7) % 8, back = i % 4 === 3; if (how === 'クリック') for (let k = 0; k < n; k++) await sb(p, t).click({ button: back ? 'right' : 'left' }); else { await sb(p, t).focus(); for (let k = 0; k < n; k++) await p.keyboard.press(back ? 'Shift+Enter' : 'Enter'); } want[t] = (want[t] + (back ? -n : n) + 30) % 3;
        if (how === '再読み込み') await reload(p); else { await shut(p); p = await at(c, FILE); } const g = await st(p); if (JSON.stringify(g) !== JSON.stringify({ A: ST[want.A], B: ST[want.B], C: ST[want.C] })) { lost++; console.log('  不一致', i, JSON.stringify(g)); } } eq(`${how}: 連続で切り替えて直ちに${how === '再読み込み' ? '再読み込み' : '閉じる'} ${CYCLES}回の不一致`, lost, 0); }
  });

  await run('JSON', async (ctx) => {
    let c = await ctx(); let p = await seed3(c); await setSt(p, 'A', 'inprogress'); await setSt(p, 'B', 'close'); const d = await dump(p); eq('書き出しの status と done', d.todos.map((t) => [t.title, t.status, t.done]).sort(), [['A', 'inprogress', false], ['B', 'close', true], ['C', 'open', false]]);
    const c2 = await ctx(); const q = await at(c2, FILE); await importText(q, d.text); await reload(q); eq('別環境へ完全に復元', (await dump(q)).todos, d.todos); await setSt(q, 'A', 'close'); await importText(q, d.text); eq('上書きで状態も戻る', await st(q), { A: 'inprogress', B: 'close', C: 'open' });
    for (const [v, f] of [['1.0', V10], ['1.1.0', V11]]) { const o = await at(await ctx(), f); await importText(o, d.text); eq(`${VERSION} の JSON を ${v} で読める`, (await dump(o)).todos.map((t) => [t.title, t.done]).sort(), [['A', false], ['B', true], ['C', false]]); }
    const base = (await dump(q)).todos; for (const s of ['bogus', '', null, 1, {}, 'OPEN', '__proto__', '<img>']) { await importText(q, pack([mk('z', { status: s })])); eq(`不正な status を拒否: ${JSON.stringify(s)}`, [(await notice(q)).includes('読み込めませんでした'), (await dump(q)).todos], [true, base]); }
    const c3 = await ctx(); const r = await at(c3, FILE); await importText(r, pack([old('n1', { done: true }), old('n2'), mk('m1', { done: true, status: 'open' }), mk('m2', { done: false, status: 'close' }), mk('m3', { done: true, status: 'inprogress' })])); eq('status なしと、done との食い違いは done に合わせる', await st(r), { 'T-m1': 'close', 'T-m2': 'open', 'T-m3': 'close', 'T-n1': 'close', 'T-n2': 'open' });
    const strip = JSON.stringify({ ...JSON.parse(d.text), todos: d.todos.map(({ status, ...t }) => t) }); await importText(q, strip); console.log('INFO inprogress の TODO に、status のない旧版 JSON を上書きすると', JSON.stringify(await st(q)));
  });

  finish();
});
