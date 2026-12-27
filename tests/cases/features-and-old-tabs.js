// 期限の初期値、n キー、状態ボタン、リンク、JSON と、旧版のタブとの同時使用
const { FILE, VERSION, oldVersion, main } = require('../lib/support');
const { mk, old, pack, start } = require('../lib/harness');
const CYCLES = 40;
// 1.3.0 から、40文字(スキームを含む)を超える URL は、ホストまでは残して後ろを省き「…」を付けて表示する(#32)。元の URL は title に入る
const short = (u) => { const host = /^https?:\/\/[^/?#]*/i.exec(u)[0].length; return u.length <= 40 || host >= u.length ? u : `${u.slice(0, Math.max(host, 39))}…`; };
const shownText = (text, urls) => { let out = '', at = 0; for (const u of urls) { const i = text.indexOf(u, at); out += text.slice(at, i) + short(u); at = i + u.length; } return out + text.slice(at); };

main(async () => {
  const { eq, install, ready, open, reload, shut, settle, idb, dump, titles, row, setDone, btn, add, edit, manage, addCat, editCat, delCat, importText, overflow, notice, deaf, run, external, finish, openAdd, closeAdd, inAdd, fillAdd, openEdit } = await start();

  const V10 = oldVersion('1.0'), V11 = oldVersion('1.1.0'), V120 = oldVersion('1.2.0'), V121 = oldVersion('1.2.1'), ST = ['open', 'inprogress', 'close'];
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
    p = await at(c, FILE, { time: new Date(T) }); await fillAdd(p, '#add-due', ''); await add(p, '期限なし'); eq('消すと期限なし・次は初期値に戻る', [(await dump(p)).todos.find((t) => t.title === '期限なし').due, await due(p)], ['', '2026-12-25']);
    await fillAdd(p, '#add-due', '2026-12-25'); await p.waitForTimeout(100); await fillAdd(p, '#add-due', '2026-12-27'); await p.clock.runFor(180000); eq('選んだ日付は日付が変わっても変わらない', await due(p), '2026-12-27');
    await reopen('2026-12-26T03:00:00Z'); eq('選んだ日付は翌日以降の復元でも変わらない', await due(p), '2026-12-27');
    await fillAdd(p, '#add-due', ''); await reopen('2026-12-27T03:00:00Z'); eq('消した状態も復元', await due(p), ''); await p.clock.runFor(86400000); eq('消した状態は日付が変わっても空', await due(p), ''); await fillAdd(p, '#add-title', 'x'); await inAdd(p, () => p.click('#add-form button[type=submit]'));
    await reopen('2026-12-27T03:00:00Z'); await fillAdd(p, '#add-title', '題名だけ'); await reopen('2026-12-30T03:00:00Z'); eq('題名だけの下書きは、復元した日の翌日になる', [await p.inputValue('#add-title'), await due(p)], ['題名だけ', '2026-12-31']);
    await fillAdd(p, '#add-title', ''); await reopen('2026-12-30T03:00:00Z'); eq('題名を消せば下書きも消える', [await due(p), await p.textContent('#message')], ['2026-12-31', '']); await shut(p); eq('(保存内容にも残らない)', await draftAdd(c), null);
    p = await at(c, FILE, { time: new Date('2026-12-30T14:58:00Z') }); await fillAdd(p, '#add-due', '2026-12-31'); await p.clock.runFor(180000); eq('翌日と同じ日付を自分で選んだ場合も変わらない', await due(p), '2026-12-31');
    { const c2 = await ctx(); const q = await at(c2, FILE, { time: new Date('2026-12-24T03:00:00Z') }); await inAdd(q, async () => { await q.focus('#add-due'); await q.keyboard.press('ArrowUp'); }); const v = await due(q); await q.clock.runFor(86400000); eq('キーボードで変えた日付も変わらない', [v !== '2026-12-25', await due(q) === v], [true, true]); }
    { const c2 = await ctx(); const a = await at(c2, V11); await fillAdd(a, '#add-title', '旧下書き'); await a.waitForTimeout(500); await shut(a); const b = await at(c2, FILE); eq('1.1.0 の期限なしの下書きは期限なしのまま', [await b.inputValue('#add-title'), await due(b)], ['旧下書き', '']); }
  });

  await run('2 n キー', async (ctx) => {
    const c = await ctx({ viewport: { width: 1000, height: 500 } }); const p = await at(c, FILE); await addCat(p, 'K'); for (let i = 0; i < 12; i++) await add(p, 'T' + i); await p.reload(); await ready(p); await manage(p);
    // 1.3.0 から、n キーは追加の入力画面(モーダル)を開き、タイトル欄にフォーカスする
    const foc = () => p.evaluate(() => document.activeElement.id); const off = async (s) => { await closeAdd(p); await p.evaluate(() => { document.activeElement.blur(); }); if (s) await p.locator(s).first().focus(); };
    const shown = () => p.evaluate(() => { const d = document.querySelector('#add-dialog'), r = document.querySelector('#add-title').getBoundingClientRect(); return d.open && r.top >= 0 && r.bottom <= innerHeight; });
    await off(); await p.evaluate(() => scrollTo(0, 1e6)); await p.keyboard.press('n'); eq('n で開いてタイトル欄へ・文字は入らない・見える位置', [await foc(), await p.inputValue('#add-title'), await shown()], ['add-title', '', true]);
    await p.locator('#add-categories input').first().focus(); await p.keyboard.press('n'); eq('開いている間、カテゴリの選択で n を押しても移らない', [await foc() === 'add-title', await p.locator('#add-categories input').first().evaluate((e) => e === document.activeElement)], [false, true]);
    for (const [n, s] of [['状態ボタン', '#list .status'], ['削除ボタン', '#list .delete'], ['絞り込み', 'input[name=filter]'], ['カテゴリの管理', '#categories-summary']]) { await off(s); await p.keyboard.press('n'); eq(`${n}にフォーカスがあっても動く`, [await foc(), await shown()], ['add-title', true]); }
    for (const m of ['Control', 'Alt', 'Meta', 'Control+Shift']) { await off('#list .status'); await p.evaluate(() => { window.__prev = null; addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'n') window.__prev = e.defaultPrevented; }, { once: true }); }); if (m === 'Alt') await p.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', altKey: true, bubbles: true, cancelable: true }))); else await p.evaluate((m) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', ctrlKey: m.includes('Control'), metaKey: m === 'Meta', shiftKey: m.includes('Shift'), bubbles: true, cancelable: true })), m); eq(`${m}+n では動かない`, [await foc() === 'add-title', await p.evaluate(() => window.__prev), await p.locator('#add-dialog[open]').count()], [false, false, 0]); }
    await openEdit(btn(p.locator('#list > li').first(), '編集')); await manage(p);
    for (const [n, s, v] of [['タイトル', '#add-title', 1], ['検索', '#search', 1], ['カテゴリ名', '#category-name', 1], ['メモ', '#list form textarea', 1], ['編集中のタイトル', '#list form input[type=text]', 1], ['期限', '#add-due', 0], ['並び順', '#sort', 0]]) { await off(); if (s.startsWith('#add-')) await openAdd(p); const l = p.locator(s); if (v) await l.fill(''); await l.focus(); await p.keyboard.press('n'); eq(`入力中(${n})は移動しない`, [await l.evaluate((e) => e === document.activeElement), v ? await l.inputValue() : ''], [true, v ? 'n' : '']); }
    await off('#list .status'); eq('IME 変換中は動かない', await p.evaluate(() => { const a = document.activeElement; const k = (o) => a.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', code: 'KeyN', bubbles: true, cancelable: true, ...o })); k({ isComposing: true }); const r = [document.activeElement === a]; document.dispatchEvent(new CompositionEvent('compositionstart')); k({}); r.push(document.activeElement === a); document.dispatchEvent(new CompositionEvent('compositionend')); return r; }), [true, true]);
    await p.focus('#search'); await p.fill('#search', ''); const cdp = await c.newCDPSession(p); await cdp.send('Input.imeSetComposition', { text: 'ん', selectionStart: 1, selectionEnd: 1 }); await p.keyboard.press('n'); eq('検索欄で実際に変換中でも移動しない', await foc(), 'search');
  });

  await run('3 削除ボタン', async (ctx) => {
    for (const [w, touch] of [[360, true], [1000, false]]) { const c = await ctx({ viewport: { width: w, height: 740 }, hasTouch: touch }); const p = await at(c, FILE); await addCat(p, 'K'); await add(p, 'A', ['K']);
      // 1.3.0 から、削除はアイコンのボタンで、編集ボタンは Tab のときだけ見える。ふつうのボタン(状態ボタン、カテゴリの「追加」)より小さく、同じ行で押せるほかの要素から離れていること
      const g = await p.evaluate(() => { const b = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
        return [['#list > li', '#list .status'], ['#category-list > li', '#category-form button']].map(([q, ref]) => { const box = document.querySelector(q), d = b(box.querySelector('.delete')), e = b(document.querySelector(ref));
          const near = [...box.querySelectorAll('button, a, .title, .category-view > p')].filter((x) => !x.classList.contains('delete')).map(b).filter((r) => r.w > 1 && r.h > 1 && r.y < d.b && d.y < r.b && r.x < d.x).map((r) => d.x - r.r);
          return [d.w >= 24 && d.h >= 24, d.w * d.h < e.w * e.h, d.h < e.h, near.length > 0 && Math.min(...near) >= 8, d.r <= innerWidth]; }); });
      eq(`${w}px: 24px 以上・ふつうのボタンより小さい・間隔あり`, g, [[true, true, true, true, true], [true, true, true, true, true]]);
      eq(`${w}px: 横はみ出しなし`, await overflow(p), 0); await btn(row(p, 'A'), '削除').click(); eq(`${w}px: 押せて元に戻せる`, [(await titles(p)).length, (await p.click('#undo-button'), await titles(p)).length], [0, 1]); }
  });

  await run('4 状態ボタン', async (ctx) => {
    const c = await ctx(); let p = await seed3(c); const s = () => sb(p, 'A').getAttribute('data-status'); const seq = async (f, n = 3) => { const r = []; for (let i = 0; i < n; i++) { await f(); r.push(await s()); } return r; };
    eq('既定は open・チェックボックスなし', [await st(p), await p.locator('#list input[type=checkbox]').count()], [{ A: 'open', B: 'open', C: 'open' }, 0]);
    eq('左クリックで順行', await seq(() => sb(p, 'A').click()), ['inprogress', 'close', 'open']); eq('右クリックで逆行', await seq(() => sb(p, 'A').click({ button: 'right' })), ['close', 'inprogress', 'open']);
    for (const [k, want] of [['Space', ST.slice(1).concat('open')], ['Enter', ST.slice(1).concat('open')], ['Shift+Enter', ['close', 'inprogress', 'open']], ['Shift+Space', ['close', 'inprogress', 'open']]]) { await sb(p, 'A').focus(); eq(`${k} とフォーカス維持`, [await seq(() => p.keyboard.press(k)), await sb(p, 'A').evaluate((e) => e === document.activeElement)], [want, true]); }
    await sb(p, 'A').focus(); await p.keyboard.down('Enter'); await p.keyboard.down('Enter'); await p.keyboard.down('Enter'); await p.keyboard.up('Enter'); eq('押しっぱなしで進み続けない', await s(), 'inprogress'); await p.keyboard.press('Shift+Enter');
    await row(p, 'A').locator('.title').click(); eq('1.3.0 からタイトルの左クリックは編集を開き、状態は変わらない', [await row(p, 'A').locator('.edit').count(), await s()], [1, 'open']); await p.keyboard.press('Escape'); await row(p, 'A').locator('.meta').click(); await row(p, 'A').click({ position: { x: 3, y: 3 } }); await row(p, 'A').locator('.title').click({ button: 'right' }); await sb(p, 'A').click({ button: 'middle' }); eq('タイトル・余白・右クリック・中クリックでは変わらない', await s(), 'open');
    eq('長押し等で contextmenu の後に click が届いても1段階', await sb(p, 'A').evaluate((e) => { e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); e.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); return e.dataset.status; }), 'close'); await sb(p, 'A').click(); eq('その後の左クリックは効く', await s(), 'open');
    await setSt(p, 'B', 'inprogress'); await setSt(p, 'C', 'close'); const f = async (v) => { await p.locator(`input[name=filter][value="${v}"]`).check({ force: true }); return titles(p); };
    eq('絞り込みの名前', (await p.locator('.segments span').allTextContents()), ['すべて', '未完了', 'Open', 'In-Progress', 'Closed', '期限切れ']); eq('絞り込みの結果', [await f('all'), await f('open'), await f('status-open'), await f('inprogress'), await f('done')], [['A', 'B', 'C'], ['A', 'B'], ['A'], ['B'], ['C']]); eq('件数は open と inprogress', await p.textContent('#count'), '未完了 2件 ・ 完了 1件 ・ 期限切れ 0件');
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
    await importText(p, pack(T.map(([t], i) => mk('u' + String(i).padStart(3, '0'), { title: 'x', memo: t })))); const res = async () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#list > li')].map((l) => [l.dataset.id, { t: l.querySelector('.memo').textContent, a: [...l.querySelectorAll('.memo a')].map((a) => [a.getAttribute('title') ?? a.textContent, a.getAttribute('href'), a.target, a.rel, a.textContent, a.getAttribute('title')]) }]))); const r = await res();
    T.forEach(([t, want], i) => { const g = r['u' + String(i).padStart(3, '0')]; eq(JSON.stringify(t).slice(0, 70), [g.t, g.a], [shownText(t, want.map(([x]) => x)), want.map(([x, h]) => [x, h, '_blank', 'noopener noreferrer', short(x), short(x) === x ? null : x])]); });
    for (const t of ['https://exampl%65.com/', 'https://google.com%2eevil.example/', 'http://3232235777/', 'https://good.example%E3%80%82evil.example/']) { await importText(p, pack([mk('enc', { title: t })])); console.log('INFO 表示と行き先', t, '→', JSON.stringify(await p.locator('#list > li[data-id=enc] .title a').evaluateAll((a) => a.map((x) => x.href)))); }
    // 無作為の組み合わせで、文字が変わらないことと行き先の性質を確かめる
    let x = 7; const rnd = (n) => (x = (x * 48271) % 2147483647) % n; const tok = ['http://', 'https://', 'HTTP://', 'a.example', 'evil.example', '@', ':', '/', '?', '#', '%40', '%2f', '%', '\\', '(', ')', '[', ']', ',', ';', '.', ' ', '\n', '"', "'", '<', '>', '&', 'javascript:', 'あ', '。', '\u202E', '\u0000', '80', '[::1]', '=', '\t'];
    const fuzz = Array.from({ length: 3000 }, (_, i) => mk('f' + i, { title: 'f', memo: 'q' + Array.from({ length: 2 + rnd(9) }, () => tok[rnd(tok.length)]).join('') })); await importText(p, pack(fuzz)); const m = new Map(fuzz.map((t) => [t.id, t.memo])); const out = await res();
    const bad = []; let links = 0; for (const [id, memo] of m) { const g = out[id]; if (g.t !== shownText(memo, g.a.map(([o]) => o))) bad.push(['文字', memo, g.t]); for (const [text, href, , , shown, title] of g.a) { links++; if (shown !== short(text) || title !== (shown === text ? null : text)) bad.push(['表示', text, shown, title]); const u = new URL(href); if (!/^https?:$/.test(u.protocol) || u.username || u.password || !memo.includes(text) || new URL(text).href !== href || !(text.toLowerCase().includes(u.hostname) || (/^https?:\/\/[\d.]+(?=[:/?#]|$)/i.test(text) && /^[\d.]+$/.test(u.hostname)))) bad.push(['行き先', text, href]); } } eq(`無作為 3000件(リンク ${links}本)で文字と行き先が一致`, bad.slice(0, 3), []); eq('リンクが十分ある', links > 100, true);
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

  // #23: 存在しない TODO の状態の印(cells の status:<ID>)は掃除し、「元に戻す」で作り直す
  await run('状態の印の掃除', async (ctx) => {
    // localStorage と IndexedDB の保存データにある status: の印
    const marks = async (c, p) => { const ls = JSON.parse((await lsAll(p))['local-todo:data']).cells, db = JSON.parse((await idb(c, {})).doc).cells; return [ls, db].map((x) => Object.keys(x).filter((k) => k.startsWith('status:')).sort()); };
    { const c = await ctx(); const p = await seed3(c); await setSt(p, 'A', 'inprogress'); await setSt(p, 'B', 'inprogress'); await settle(p); const id = await row(p, 'A').getAttribute('data-id'), idB = await row(p, 'B').getAttribute('data-id');
      const both = [`status:${id}`, `status:${idB}`].sort(); eq('(前提)inprogress の印が両方の保存先にある', await marks(c, p), [both, both]);
      await btn(row(p, 'A'), '削除').click(); await settle(p); eq('inprogress の TODO を削除すると、両方の保存先から印が消える', await marks(c, p), [[`status:${idB}`], [`status:${idB}`]]);
      await p.click('#undo-button'); await settle(p); eq('「元に戻す」で inprogress に戻り、印も作り直す', [await st(p), await marks(c, p)], [{ A: 'inprogress', B: 'inprogress', C: 'open' }, [both, both]]);
      await reload(p); eq('再読み込み後も inprogress のまま', await st(p), { A: 'inprogress', B: 'inprogress', C: 'open' });
      await setSt(p, 'B', 'close'); await p.click('#clear-done'); await settle(p); eq('close にして一括削除しても印は残らない', [await titles(p), await marks(c, p)], [['A', 'C'], [[`status:${id}`], [`status:${id}`]]]); }
    // 旧版 1.1.0 のタブを同時に開いている間に、新版で削除して元に戻す
    for (const oldLast of [true, false]) {
      const c = await ctx(); const n = await seed3(c); await setSt(n, 'A', 'inprogress'); await settle(n); const o = await at(c, V11);
      await btn(row(n, 'A'), '削除').click(); await settle(o); await edit(o, 'B', (x) => x.locator('textarea').fill('旧メモ')); await add(o, 'D'); await settle(n);
      await n.click('#undo-button'); await settle(n); await settle(o); await edit(o, 'C', (x) => x.locator('textarea').fill('旧メモ2')); await settle(n);
      await shut(oldLast ? n : o); await shut(oldLast ? o : n); const q = await at(c, FILE); const d = await dump(q); const memo = Object.fromEntries(d.todos.map((t) => [t.title, t.memo]));
      eq(`1.1.0 のタブと同時使用(${oldLast ? '1.1.0' : VERSION} を最後に閉じる): 状態と旧版の変更が残る`, [await st(q), memo.B, memo.C], [{ A: 'inprogress', B: 'open', C: 'open', D: 'open' }, '旧メモ', '旧メモ2']);
      await reload(q); eq(`1.1.0 のタブと同時使用(${oldLast ? '1.1.0' : VERSION} を最後に閉じる): 再読み込み後も inprogress`, (await st(q)).A, 'inprogress');
    }
    // 1.2.1 は status:<ID> を書く版。新版で掃除した印を 1.2.1 のタブが書き戻しても、データを失わず、印は掃除し直され、保存が繰り返し続かない
    const writes = (p, ms) => p.evaluate(async (t) => { const k = 'local-todo:data'; let last = localStorage.getItem(k), n = 0; const end = Date.now() + t; while (Date.now() < end) { await new Promise((r) => setTimeout(r, 50)); const v = localStorage.getItem(k); if (v !== last) { n++; last = v; } } return n; }, ms);
    for (const oldLast of [true, false]) {
      const c = await ctx(); const n = await seed3(c); await setSt(n, 'A', 'inprogress'); await settle(n); const o = await at(c, V121); await settle(o);
      const [id, idB, idC] = await Promise.all(['A', 'B', 'C'].map((t) => row(n, t).getAttribute('data-id')));
      await btn(row(n, 'A'), '削除').click(); await settle(n); await settle(o);
      // 1.2.1 のタブで変更して保存させる。1.2.1 は掃除された status:A を持ったまま書く
      await o.evaluate((k) => { const set = Storage.prototype.setItem; window.__back = false; Storage.prototype.setItem = function (a, b) { if (a === 'local-todo:data' && JSON.parse(b).cells[k]) window.__back = true; return set.call(this, a, b); }; }, `status:${id}`);
      await edit(o, 'B', (x) => x.locator('textarea').fill('旧メモ')); await setSt(o, 'C', 'inprogress'); await settle(o); await settle(n); await settle(o); await settle(n);
      eq(`1.2.1 のタブと同時使用: (前提)1.2.1 のタブが、掃除した印を書き戻す`, await o.evaluate(() => window.__back), true);
      const quiet = await writes(n, 3000);
      eq(`1.2.1 のタブと同時使用: 削除と 1.2.1 の変更が両方のタブに残る`, [await titles(n), await st(n), await titles(o), (await dump(n)).todos.find((t) => t.title === 'B').memo], [['B', 'C'], { B: 'open', C: 'inprogress' }, ['B', 'C'], '旧メモ']);
      eq(`1.2.1 のタブと同時使用: 掃除した印は残らず、1.2.1 が付けた印は残る`, (await marks(c, n)).map((m) => [m.includes(`status:${id}`), m.includes(`status:${idC}`)]), [[false, true], [false, true]]);
      eq(`1.2.1 のタブと同時使用: 落ち着いた後の 3 秒間に保存を繰り返さない`, quiet, 0);
      await n.click('#undo-button'); await settle(n); await settle(o); await settle(n);
      eq(`1.2.1 のタブと同時使用: 「元に戻す」で A は inprogress に戻る`, [await st(n), await st(o)], [{ A: 'inprogress', B: 'open', C: 'inprogress' }, { A: 'inprogress', B: 'open', C: 'inprogress' }]);
      await shut(oldLast ? n : o); await shut(oldLast ? o : n); const q = await at(c, FILE); await settle(q);
      eq(`1.2.1 のタブと同時使用(${oldLast ? '1.2.1' : VERSION} を最後に閉じる): 開き直しても状態とメモが残り、印は存在する TODO の分だけ`, [await st(q), (await dump(q)).todos.find((t) => t.title === 'B').memo, (await marks(c, q)).flat().every((k) => [id, idB, idC].includes(k.slice(7)))], [{ A: 'inprogress', B: 'open', C: 'inprogress' }, '旧メモ', true]);
      eq(`1.2.1 のタブと同時使用(${oldLast ? '1.2.1' : VERSION} を最後に閉じる): 開き直した後も保存を繰り返さない`, await writes(q, 2000), 0);
    }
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
    const c2 = await ctx(); const q = await at(c2, FILE); await importText(q, d.text); await reload(q); eq('別環境へ完全に復元', (await dump(q)).todos, d.todos); await setSt(q, 'A', 'close'); await importText(q, d.text); eq('古い JSON を読み込んでも、新しい状態は残る', await st(q), { A: 'close', B: 'close', C: 'open' });
    await setSt(p, 'A', 'close'); await setSt(p, 'C', 'inprogress'); const d2 = await dump(p); await importText(q, d2.text); eq('新しい JSON を読み込むと、状態も新しい方になる', await st(q), { A: 'close', B: 'close', C: 'inprogress' });
    // 複数のタブ(同じ保存先)で、片方が JSON を読み込んでも、もう片方の変更や削除が失われない(#5)
    for (const first of ['読み込む側が先に開く', '変更する側が先に開く']) {
      const c4 = await ctx(); let a = await at(c4, FILE); await addCat(a, 'K'); for (const t of ['A', 'B', 'C']) await add(a, t, t === 'C' ? ['K'] : []); await settle(a);
      const json = (await dump(a)).text; let b = await at(c4, FILE); if (first === '読み込む側が先に開く') { await a.reload(); await settle(a); }
      await add(b, 'D'); await btn(row(b, 'C'), '削除').click(); await delCat(b, 'K'); await setSt(b, 'B', 'inprogress'); await settle(b);
      await importText(a, json); await settle(a); await reload(a); await reload(b);
      for (const [who, p] of [['読み込んだタブ', a], ['変更したタブ', b]]) eq(`複数タブ(${first}): ${who}は、もう片方の追加・削除・状態を失わず、削除したものも戻らない`, [await titles(p), await st(p), (await dump(p)).categories], [['A', 'B', 'D'], { A: 'open', B: 'inprogress', D: 'open' }, []]);
      // 読み込んだ側の削除も、別のタブでその JSON を読み込んでも戻らない
      await btn(row(a, 'A'), '削除').click(); await settle(a); await importText(b, json); await settle(b); await reload(a); await reload(b);
      eq(`複数タブ(${first}): 削除した A は、別のタブの読み込みでも戻らない`, [await titles(a), await titles(b)], [['B', 'D'], ['B', 'D']]);
    }
    const jsonOf = async (p) => JSON.parse((await dump(p)).text);
    {
      // 書き出しの cells は状態の印(status:)だけで、設定と下書きを含めない
      const p5 = await seed3(await ctx()); await setSt(p5, 'A', 'inprogress'); await p5.locator('input[name=filter][value=done]').check({ force: true }); await manage(p5); await p5.fill('#category-name', '下書き'); await p5.waitForTimeout(600); await settle(p5);
      const kinds = (cells) => [...new Set(Object.keys(cells).map((k) => k.split(':')[0]))].sort();
      const stored = kinds(JSON.parse((await lsAll(p5))['local-todo:data']).cells); eq('保存データには設定と下書きと状態の印がある', ['draft', 'settings', 'status'].every((k) => stored.includes(k)), true);
      eq('書き出しの cells は状態の印だけ', kinds((await jsonOf(p5)).cells), ['status']);
    }
    // 別の端末(X と Y)の間の削除と変更。新しさは更新番号で比べるため、変更の番号が削除より後であることも確かめる(#5)
    const lastOf = (rec) => Math.max(...[rec.v.born, ...Object.values(rec.v).filter(Array.isArray), ...Object.values(rec.v.c ?? {})].filter((s) => Array.isArray(s) && typeof s[0] === 'number').map((s) => s[0]));
    const devices = async () => { const x = await at(await ctx(), FILE); await addCat(x, 'K'); await add(x, 'A'); await add(x, 'B'); await settle(x); const y = await at(await ctx(), FILE); await importText(y, (await dump(x)).text); await settle(y); return [x, y]; };
    const editAK = async (p) => { for (const s of ['inprogress', 'close', 'open', 'inprogress']) await setSt(p, 'A', s); await editCat(p, 'K', { name: 'K2' }); await editCat(p, 'K2', { name: 'K' }); await editCat(p, 'K', { color: 'blue' }); await settle(p); };
    const changedAfter = (from, gones) => { const a = from.todos.find((t) => t.title === 'A'), k = from.categories.find((c) => c.name === 'K'); return [lastOf(a) > gones.todos[a.id][0], lastOf(k) > gones.categories[k.id][0]]; };
    {
      // (a) Y で削除した A と K は、X で削除より後に変更された JSON を読み込んでも戻らない(削除を優先する)
      const [x, y] = await devices(); await btn(row(y, 'A'), '削除').click(); await delCat(y, 'K'); await settle(y); await editAK(x);
      const fromX = await jsonOf(x); eq('X の A と K の変更は、Y の削除より後の番号', changedAfter(fromX, (await jsonOf(y)).gones), [true, true]);
      await importText(y, JSON.stringify(fromX)); await settle(y); await reload(y); eq('この端末で削除した TODO とカテゴリは、削除の後に変更された JSON からも戻らない', [await titles(y), (await dump(y)).categories], [['B'], []]);
    }
    {
      // (b) X で削除した A と K は、Y で削除より後に変更していれば、X の JSON を読み込んでも残る
      const [x, y] = await devices(); await btn(row(x, 'A'), '削除').click(); await delCat(x, 'K'); await settle(x); await editAK(y);
      const fromX = await jsonOf(x); eq('Y の A と K の変更は、X の削除より後の番号', changedAfter(await jsonOf(y), fromX.gones), [true, true]);
      await importText(y, JSON.stringify(fromX)); await settle(y); await reload(y); const r = await dump(y);
      eq('JSON 側で削除されていても、この端末で後から変更した TODO とカテゴリは残る', [await titles(y), (await st(y)).A, r.categories.map((c) => [c.name, c.color])], [['A', 'B'], 'inprogress', [['K', 'blue']]]);
    }
    {
      // (c) 往復: X で削除した A と K を Y で削除より後に変更すると、Y が X の JSON を読み込んでも残り、その後 X が Y の JSON を読み込むと X にも戻る(後の変更を残す)
      const [x, y] = await devices(); await btn(row(x, 'A'), '削除').click(); await delCat(x, 'K'); await settle(x); await editAK(y);
      const fromX = await jsonOf(x); eq('往復: Y の A と K の変更は、X の削除より後の番号', changedAfter(await jsonOf(y), fromX.gones), [true, true]);
      await importText(y, JSON.stringify(fromX)); await settle(y); await reload(y); eq('往復: Y が X の JSON を読み込んでも A は残る', await titles(y), ['A', 'B']);
      await importText(x, (await dump(y)).text); await settle(x); await reload(x); const r = await dump(x);
      eq('往復: X が Y の JSON を読み込むと、A と K が Y の変更内容で戻る', [await titles(x), (await st(x)).A, r.categories.map((c) => [c.name, c.color])], [['A', 'B'], 'inprogress', [['K', 'blue']]]);
    }
    for (const [v, f] of [['1.0', V10], ['1.1.0', V11], ['1.2.0', V120], ['1.2.1', V121]]) { const o = await at(await ctx(), f); await importText(o, d.text); eq(`${VERSION} の JSON を ${v} で読める`, (await dump(o)).todos.map((t) => [t.title, t.done]).sort(), [['A', false], ['B', true], ['C', false]]); }
    const base = (await dump(q)).todos; for (const s of ['bogus', '', null, 1, {}, 'OPEN', '__proto__', '<img>']) { await importText(q, pack([mk('z', { status: s })])); eq(`不正な status を拒否: ${JSON.stringify(s)}`, [(await notice(q)).includes('読み込めませんでした'), (await dump(q)).todos], [true, base]); }
    const c3 = await ctx(); const r = await at(c3, FILE); await importText(r, pack([old('n1', { done: true }), old('n2'), mk('m1', { done: true, status: 'open' }), mk('m2', { done: false, status: 'close' }), mk('m3', { done: true, status: 'inprogress' })])); eq('status なしと、done との食い違いは done に合わせる', await st(r), { 'T-m1': 'close', 'T-m2': 'open', 'T-m3': 'close', 'T-n1': 'close', 'T-n2': 'open' });
    const strip = JSON.stringify({ ...JSON.parse(d.text), todos: d.todos.map(({ status, ...t }) => t) }); await importText(q, strip); console.log('INFO inprogress の TODO に、status のない旧版 JSON を上書きすると', JSON.stringify(await st(q)));
  });

  finish();
});
