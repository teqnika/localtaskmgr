// open / inprogress / close の状態ボタン。1.0 と 1.1.0 からの更新、旧版のタブとの同時使用を含む
const fs = require('fs'), path = require('path');
const { FILE, VERSION, launch, dirUrl, tempDir, oldVersion, eq, ok, main, fillAdd, submitAdd, openEdit } = require('../lib/support');

main(async () => {
  const V110 = oldVersion('1.1.0'), V100 = oldVersion('1.0');
  const dir = tempDir('status');
  for (const [n, f] of [['new', FILE], ['old', V110], ['v1', V100]]) fs.copyFileSync(f, path.join(dir, n + '.html'));   // 同じ保存先を共有する
  const base = await dirUrl(dir);
  const browser = await launch(); const errors = [];
  const open = async (c, n = 'new') => { const p = await c.newPage(); await p.goto(`${base}${n}.html`); await p.waitForSelector('#main:not([hidden])'); return p; };
  const shut = async (p) => { const d = p.waitForEvent('close'); await p.close({ runBeforeUnload: true }); await d; };
  const run = async (name, fn, o = {}) => {
    const c = await browser.newContext({ viewport: { width: 1000, height: 700 }, ...o }); c.setDefaultTimeout(5000); c.downloads = [];
    c.on('page', (p) => { p.on('dialog', (d) => d.accept()); p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); }); p.on('download', (d) => c.downloads.push(d)); });
    try { await fn(c); } catch (e) { ok(`${name}: 途中で止まらない`, false, String(e.message).split('\n')[0]); } await c.close();
  };
  const T = (id, o = {}) => ({ id, title: id, due: '', priority: 'mid', memo: '', done: false, createdAt: 100 - id.charCodeAt(0), categories: [], ...o });
  const load = async (p, todos) => { await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, categories: [], todos })) }); await p.waitForTimeout(250); };
  const S = (t) => ({ status: t, done: t === 'close' });
  const wait = (p) => p.waitForTimeout(500);
  const row = (p, t) => p.locator('.item', { has: p.locator('.title', { hasText: new RegExp(`^${t}$`) }) });
  const btn = (p, t) => row(p, t).locator('.status');
  // 画面の表記(1.3.0 から Open / In-Progress / Closed)を、保存する値に読み替えて比べる。ほかの表記はそのまま残して失敗させる
  const LABELS = { Open: 'open', 'In-Progress': 'inprogress', Closed: 'close' };
  const key = (text) => (Object.hasOwn(LABELS, text) ? LABELS[text] : `表記不正(${text})`);
  const st = async (p, t) => key(await btn(p, t).innerText());
  const all = async (p) => (await p.locator('.item').evaluateAll((x) => x.map((e) => [e.querySelector('.title').textContent, e.querySelector('.status').innerText]))).map(([t, s]) => `${t}:${key(s)}`).join(' ');
  const box = (p, t) => row(p, t).locator('.view > input');                       // 1.1.0 / 1.0 のチェックボックス
  const exported = async (c, p) => { const n = c.downloads.length; await p.click('#export'); while (c.downloads.length === n) await p.waitForTimeout(20); return JSON.parse(fs.readFileSync(await c.downloads.at(-1).path(), 'utf8')); };

  // ---- 操作 ----
  await run('マウス', async (c) => {
    const p = await open(c); await load(p, [T('a'), T('b')]); const seq = [];
    for (let i = 0; i < 3; i++) { await btn(p, 'a').click(); seq.push(await st(p, 'a')); } eq('左クリックで順行', seq, ['inprogress', 'close', 'open']);
    seq.length = 0; for (let i = 0; i < 3; i++) { await btn(p, 'a').click({ button: 'right' }); seq.push(await st(p, 'a')); } eq('右クリックで逆行', seq, ['close', 'inprogress', 'open']);
    await btn(p, 'a').click({ button: 'middle' }); eq('中クリックでは動かない', await st(p, 'a'), 'open');
    const menu = (sel) => p.locator(sel).first().evaluate((n) => n.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    eq('右クリックメニューを止めるのは状態ボタンだけ', [await menu('.title'), await menu('.item'), await menu('.actions button'), await menu('#add-title'), await menu('.status')], [true, true, true, true, false]);
    eq('通知で変更後の状態を伝える', [await p.textContent('#message'), await p.getAttribute('#message', 'role')], ['状態を Closed にしました。', 'status']);
    await row(p, 'a').locator('.status').click(); eq('右クリックの後の左クリックは無視されない', await st(p, 'a'), 'open');
  });
  await run('二重に進まない', async (c) => {
    const p = await open(c); await load(p, [T('a')]);
    // 長押し・Ctrl+クリック: 押している間に contextmenu、離した後に click が届く
    const combo = (type, ctrlKey, gap, detail) => btn(p, 'a').evaluate(async (n, [pointerType, ctrlKey, gap, detail]) => {
      const o = { bubbles: true, cancelable: true, ctrlKey, detail }; n.dispatchEvent(new PointerEvent('pointerdown', { ...o, pointerType })); n.dispatchEvent(new MouseEvent('contextmenu', o));
      await new Promise((r) => setTimeout(r, gap)); n.dispatchEvent(new PointerEvent('pointerup', { ...o, pointerType })); n.dispatchEvent(new MouseEvent('click', o)); return n.innerText;
    }, [type, ctrlKey, gap, detail]);
    eq('タッチの長押し(すぐ離す・長く押す)と Ctrl+クリックは、1段階だけ戻る', [await combo('touch', false, 0, 1), await combo('touch', false, 1500, 1), await combo('mouse', true, 0, 1), await combo('mouse', true, 0, 0)], ['Closed', 'In-Progress', 'Open', 'Closed']);
    await btn(p, 'a').click(); eq('その後の左クリックは1段階進む', await st(p, 'a'), 'open');
  });
  await run('タッチ', async (c) => {
    const p = await open(c); await load(p, [T('a', { memo: 'メモ', due: '2027-01-02' })]); const seq = [];
    for (let i = 0; i < 3; i++) { await btn(p, 'a').tap(); seq.push(await st(p, 'a')); } eq('タップで順行', seq, ['inprogress', 'close', 'open']);
    for (const s of ['.memo', '.meta', '.tags', '.content']) await row(p, 'a').locator(s).first().tap(); eq('タップ: ボタン以外では変わらない', await st(p, 'a'), 'open');
    // 1.3.0 から、タイトルを押すと編集が開く(#31)。状態は変わらない
    await row(p, 'a').locator('.title').tap(); eq('タップ: タイトルでは編集が開き、状態は変わらない', [await row(p, 'a').locator('.edit').count(), (await p.evaluate(() => JSON.parse(localStorage.getItem('local-todo:data')).todos[0].done))], [1, false]);
  }, { hasTouch: true, isMobile: true, viewport: { width: 360, height: 640 } });
  await run('ボタン以外', async (c) => {
    const p = await open(c); await load(p, [T('a', { title: 'えらべる題名', memo: 'メモ', due: '2027-01-02' })]);
    for (const s of ['.memo', '.meta', '.tags', '.content']) for (const button of ['left', 'right']) await p.locator(`.item ${s}`).first().click({ button });
    await p.locator('.item .title').click({ button: 'right' });
    await p.locator('.item').click({ position: { x: 3, y: 3 } }); await p.locator('.item').click({ position: { x: 60, y: 60 } });
    eq('メモ・期限・カテゴリ・余白と、タイトルの右クリックでは変わらない', [await p.locator('.status').innerText(), await p.locator('.item .edit').count()], ['Open', 0]);
    await p.locator('.item .title').click(); eq('タイトルの左クリックは編集を開き、状態は変わらない(1.3.0 から)', [await p.locator('.item .edit').count(), await p.locator('.item .status').getAttribute('data-status')], [1, 'open']); await p.keyboard.press('Escape');
    const b = await p.locator('.title').boundingBox(); await p.mouse.move(b.x + 1, b.y + 12); await p.mouse.down(); await p.mouse.move(b.x + 300, b.y + 12, { steps: 5 }); await p.mouse.up();
    eq('タイトルの文字をドラッグで選択でき、状態は変わらない', [await p.evaluate(() => getSelection().toString().trim()), await p.locator('.status').innerText(), await p.locator('.item label').count()], ['えらべる題名', 'Open', 0]);
  });
  await run('キーボード', async (c) => {
    const p = await open(c); await load(p, [T('a'), T('b'), T('c')]); const seq = []; await btn(p, 'a').focus();
    const me = () => p.evaluate(() => `${document.activeElement.className}:${document.activeElement.closest('.item')?.querySelector('.title').textContent}`);
    for (const k of ['Space', 'Enter', 'Space', 'Shift+Enter', 'Shift+Space', 'Shift+Enter']) { await p.keyboard.press(k); seq.push(await st(p, 'a'), await me()); }
    eq('Space / Enter で順行、Shift で逆行し、行が動いてもフォーカスが残る', seq, ['inprogress', 'close', 'open', 'close', 'inprogress', 'open'].flatMap((x) => [x, 'status:a']));
    await p.keyboard.down('Enter'); await p.keyboard.down('Enter'); await p.keyboard.down('Enter'); await p.keyboard.up('Enter'); eq('押しっぱなしで進み続けない', await st(p, 'a'), 'inprogress');
    await p.keyboard.press('Shift+Enter'); await p.locator('input[name=filter][value=status-open]').check({ force: true }); await btn(p, 'a').focus(); await p.keyboard.press('Enter');
    eq('絞り込みで行が消えたら、隣の行のボタンへフォーカスが移る', [await all(p), await me()], ['b:open c:open', 'status:b']);
  });

  // ---- 続けて押しても、別の TODO に当たらない ----
  const three = ['A', 'B', 'C'].map((t, i) => T(t, { createdAt: i + 1 }));     // 表示は C B A の順
  const order = async (p) => (await p.locator('.title').allTextContents()).join('');
  const pick = (p, n) => p.getByRole('radio', { name: n, exact: true }).check({ force: true });
  const at = async (p, t) => { const b = await btn(p, t).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  for (const button of ['left', 'right']) for (const n of [1, 2, 3, 4, 7]) await run(`マウス ${button} ${n}回`, async (c) => {
    const p = await open(c); await load(p, three); const [x, y] = await at(p, 'C'); await p.mouse.move(x, y);
    for (let i = 0; i < n; i++) { await p.mouse.click(x, y, { button }); await p.waitForTimeout(30); }
    const want = ['open', 'inprogress', 'close'][(button === 'left' ? n : 2 * n) % 3]; const seen = [await st(p, 'C'), await st(p, 'B'), await st(p, 'A'), await order(p), await p.textContent('#count'), await row(p, 'C').evaluate((e) => getComputedStyle(e.querySelector('.title')).textDecorationLine)];
    await p.mouse.move(x + 4, y + 4); const stay = await order(p); await p.mouse.move(x + 300, y + 200); const left = await order(p);
    eq(`マウス ${button} ${n}回: 同じ TODO だけが変わり、見た目は即時、離れたら並べ替える`, [seen, stay, left], [[want, 'open', 'open', 'CBA', `未完了 ${want === 'close' ? 2 : 3}件 ・ 完了 ${want === 'close' ? 1 : 0}件 ・ 期限切れ 0件`, want === 'close' ? 'line-through' : 'none'], 'CBA', want === 'close' ? 'BAC' : 'CBA']);
  });
  await run('トリプルクリック', async (c) => { const p = await open(c); await load(p, three); const [x, y] = await at(p, 'C'); await p.mouse.click(x, y, { clickCount: 3 }); eq('間を置かない3連続クリックでも、他の TODO は変わらない', await all(p), 'C:open B:open A:open'); });
  for (const [filter, status, clicks, left] of [['Open', 'open', 1, 'BA'], ['未完了', 'open', 2, 'BA'], ['In-Progress', 'inprogress', 2, 'BA'], ['Closed', 'close', 1, 'BA'], ['Open', 'open', 3, 'CBA']]) await run(`絞り込み ${filter}`, async (c) => {
    const p = await open(c); await load(p, three.map((t) => ({ ...t, ...S(status) }))); await pick(p, filter); const [x, y] = await at(p, 'C'); for (let i = 0; i < clicks; i++) await p.mouse.click(x, y); const during = await order(p); await p.mouse.move(5, 5); const after = await order(p); await pick(p, 'すべて');
    eq(`絞り込み「${filter}」で${clicks}回: 離れるまで残り、他は変わらない`, [during, after, await st(p, 'B'), await st(p, 'A')], ['CBA', left, status, status]);
  });
  await run('保存は即時', async (c) => { let p = await open(c); await load(p, three); const [x, y] = await at(p, 'C'); await p.mouse.click(x, y); await p.mouse.click(x, y); await p.waitForTimeout(100); await shut(p); p = await open(c); eq('待っている間に閉じても保存済み', await all(p), 'B:open A:open C:close'); });
  // 待たない操作。ポインターを動かさずに行が入れ替わっても、同じ場所のクリックで別の TODO は変わらない
  for (const [name, act, after, set] of [
    ['検索', (p) => p.evaluate(() => { const s = document.querySelector('#search'); s.value = ' '; s.dispatchEvent(new Event('input')); }), 'BAC'],
    ['並び順', (p) => p.evaluate(() => { const s = document.querySelector('#sort'); s.value = 'priority'; s.dispatchEvent(new Event('change')); }), 'BAC'],
    ['絞り込み', (p) => p.evaluate(() => document.querySelector('input[name=filter][value=open]').click()), 'BA'],
    ['追加', (p) => p.evaluate(() => { document.querySelector('#add-title').value = 'D'; document.querySelector('#add-form').requestSubmit(); }), 'DBAC'],
    ['削除', (p) => p.evaluate(() => document.querySelector('[aria-label="削除: B"]').click()), 'AC'],
    ['ウィンドウの切り替え', (p) => p.evaluate(() => { window.dispatchEvent(new Event('blur')); }), 'BAC'],
    ['別タブの変更', async (p, q) => { await openEdit(q.locator('[aria-label="編集: A"]')); await q.fill('.edit textarea', 'm'); await q.locator('.edit button[type=submit]').click(); await p.waitForTimeout(400); }, 'BAC'],
  ]) await run(`待たない: ${name}`, async (c) => {
    const q = await open(c), p = await open(c); await load(p, three); const [x, y] = await at(p, 'C'); await p.mouse.click(x, y); await p.mouse.click(x, y); const before = await order(p); await act(p, q); const now = await order(p); const others = async () => (await all(p)).replace(/C:\w+/, '').trim(); const was = await others();
    await p.mouse.click(x, y); await p.mouse.click(x, y, { button: 'right' }); const same = await others() === was;
    await p.mouse.move(5, 5); const top = now[0]; const [u, v] = await at(p, top); await p.mouse.click(u, v);
    eq(`${name}では待たずに並べ替え、動いた行には当たらず、動かし直せば押せる`, [before, now, same, await st(p, top)], ['CBA', after, true, 'inprogress']);
  }, { viewport: { width: 1000, height: 1100 } });
  await run('動かさずに待つ', async (c) => { const p = await open(c); await load(p, three); const [x, y] = await at(p, 'C'); await p.mouse.click(x, y, { button: 'right' }); await p.evaluate(() => window.dispatchEvent(new Event('blur'))); await p.mouse.click(x, y); const soon = [await order(p), await st(p, 'B'), await p.textContent('#message')]; await p.waitForTimeout(1200); await p.mouse.click(x, y); eq('行が動いた直後は案内を出して変えず、約1秒後はマウスを動かさなくても押せる', [soon[0], soon[1], /状態は変えていません/.test(soon[2]), await st(p, 'B'), await st(p, 'C')], ['BAC', 'open', true, 'inprogress', 'close']); });
  await run('キーボードは待たない', async (c) => { const p = await open(c); await load(p, three); const [x, y] = await at(p, 'C'); await p.mouse.click(x, y); await p.keyboard.press('Enter'); eq('クリックの後にキーボードで close にするとすぐ並べ替える', [await order(p), await st(p, 'C')], ['BAC', 'close']); });
  await run('スクロール', async (c) => { const p = await open(c); await load(p, [...three, ...Array.from({ length: 20 }, (_, i) => T(`x${i}`, { createdAt: -i }))]); const [x, y] = await at(p, 'C'); await p.mouse.click(x, y); await p.mouse.click(x, y); await p.mouse.wheel(0, 200); await wait(p); eq('ホイールでボタンから外れても並べ替える', (await order(p)).slice(0, 2) + (await order(p)).slice(-1), 'BAC'); });
  await run('タッチの連続', async (c) => {
    const p = await open(c); await load(p, three); await btn(p, 'C').scrollIntoViewIfNeeded(); const tap = async (x, y, n) => { for (let i = 0; i < n; i++) { await p.touchscreen.tap(x, y); await p.waitForTimeout(150); } };
    let [x, y] = await at(p, 'C'); await tap(x, y, 5); const during = [await order(p), await st(p, 'C'), await st(p, 'B')]; await p.waitForTimeout(500); const still = await order(p); await p.waitForTimeout(700);
    eq('タッチで5回: 同じ TODO だけが変わり、最後のタップから約1秒後に並べ替える', [during, still, await order(p)], [['CBA', 'close', 'open'], 'CBA', 'BAC']);
    [x, y] = await at(p, 'B'); await tap(x, y, 1); eq('並べ替えた後は、上がってきた行を押せる', [await st(p, 'B'), await st(p, 'C')], ['inprogress', 'close']);
    await tap(x, y, 1); [x, y] = await at(p, 'A'); await tap(x, y, 2); eq('別の行を続けて押すと、両方とも最後のタップまで待つ', await order(p), 'BAC'); await p.waitForTimeout(1300); eq('最後のタップの後、両方を並べ替える', [await order(p), await all(p)], ['CBA', 'C:close B:close A:close']);
  }, { hasTouch: true, isMobile: true, viewport: { width: 360, height: 640 } });
  // 押すたびに待ち時間が延びても、行が動いてから2秒で反応する (#16)
  const phone = { hasTouch: true, isMobile: true, viewport: { width: 360, height: 640 } };
  for (const [name, o, press] of [['マウス', {}, (p, x, y) => p.mouse.click(x, y)], ['タッチ', phone, (p, x, y) => p.touchscreen.tap(x, y)]]) await run(`待ち時間の上限(${name})`, async (c) => {
    // 押す間隔が1秒以上空くと、上限がなくても押せて確認にならない。負荷で空いた回だけ、3回まで最初からやり直す
    let r;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const p = await open(c); await load(p, three.map((t) => ({ ...t, ...S('open') }))); await btn(p, 'C').scrollIntoViewIfNeeded(); const [x, y] = await at(p, 'C');
      await press(p, x, y); await press(p, x, y);   // C を Closed にし、待っている行を動かす
      await p.evaluate(() => { window.addEventListener('click', () => { window.pressedAt = performance.now() - window.movedAt; }, true); window.movedAt = performance.now(); window.dispatchEvent(new Event('blur')); });
      const moved = await order(p); const times = []; let changed = false;
      while (!changed && (times.at(-1) ?? 0) < 4000) { await p.waitForTimeout(300); await press(p, x, y); times.push(Math.round(await p.evaluate(() => window.pressedAt))); changed = await st(p, 'B') !== 'open'; }
      r = { attempt, moved, times, changed, gap: Math.max(...times.map((t, i) => t - (times[i - 1] ?? 0))), all: [await st(p, 'A'), await st(p, 'B'), await st(p, 'C')].join() };
      await shut(p);
      if (r.gap < 950) break;
      console.log(`INFO ${name}: 押す間隔が空いたためやり直す ${JSON.stringify(r)}`);
    }
    ok(`${name}: 押し続けると、行が動いてから2秒までは変わらず、2秒を過ぎた最初の操作で変わる`, r.moved === 'BAC' && r.gap < 950 && r.changed && r.times.at(-1) >= 1950 && r.times.slice(0, -1).every((t) => t < 2050) && r.all === 'open,inprogress,close', JSON.stringify(r));
  }, o);
  await run('タッチの絞り込み', async (c) => { const p = await open(c); await load(p, three); await pick(p, 'Open'); await btn(p, 'C').scrollIntoViewIfNeeded(); const [x, y] = await at(p, 'C'); await p.touchscreen.tap(x, y); await p.touchscreen.tap(x, y); const d = await order(p); await p.waitForTimeout(1300); eq('タッチ: 絞り込みで消える行も約1秒待つ', [d, await order(p), await st(p, 'B')], ['CBA', 'BA', 'open']); }, { hasTouch: true, isMobile: true, viewport: { width: 360, height: 640 } });

  // ---- 表示 ----
  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) await run(`表示 ${width}`, async (c) => {
    const p = await open(c); await load(p, [T('a'), T('b', S('inprogress')), T('c', S('close'))]); const tag = `${width}px ${colorScheme}`;
    const look = await p.locator('.status').evaluateAll((x) => { const lum = (v) => { const [r, g, b] = v.match(/[\d.]+/g).map((n) => { n /= 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return x.map((n) => { const s = getComputedStyle(n), r = n.getBoundingClientRect(), [a, b] = [s.color, s.backgroundColor].map(lum).sort((m, k) => k - m); const t = n.closest('.view').querySelector('.title').getBoundingClientRect(); return { w: r.width, h: r.height, fit: n.scrollWidth <= n.clientWidth, contrast: (a + 0.05) / (b + 0.05), mark: getComputedStyle(n.firstChild).background, apart: t.left >= r.right || t.bottom <= r.top, strike: getComputedStyle(n.closest('.view').querySelector('.title')).textDecorationLine, label: n.getAttribute('aria-label'), title: n.title, text: n.innerText, status: n.dataset.status }; }); });
    ok(`${tag} 幅が同じで 24px 以上、文字が収まり、タイトルに重ならず、4.5:1 以上`, new Set(look.map((l) => l.w)).size === 1 && look.every((l) => l.w >= 24 && l.h >= 24 && l.fit && l.apart && l.contrast >= 4.5), JSON.stringify(look));
    ok(`${tag} 印の形が3つとも違い、取り消し線は close だけ、読み上げと案内がある`, new Set(look.map((l) => l.mark)).size === 3 && look.map((l) => l.strike).join() === 'none,none,line-through' && look.map((l) => l.label).join() === '状態 Open: a,状態 In-Progress: b,状態 Closed: c' && look.map((l) => `${l.text}:${l.status}`).join() === 'Open:open,In-Progress:inprogress,Closed:close' && look.every((l) => /右クリック/.test(l.title)), JSON.stringify(look));
    ok(`${tag} 件数(未完了・完了・期限切れ)が1行に収まり、はみ出さない`, await p.evaluate(() => { const e = document.querySelector('#count'), r = document.createRange(); r.selectNodeContents(e); return e.textContent === '未完了 2件 ・ 完了 1件 ・ 期限切れ 0件' && ((c) => Math.max(...c) - Math.min(...c) <= 2)([...r.getClientRects()].map((x) => x.top + x.height / 2)) && e.getBoundingClientRect().right <= innerWidth && e.scrollWidth <= e.clientWidth; }));
    ok(`${tag} 横にはみ出さず、絞り込みの文字も収まる`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.segments span')].every((s) => s.scrollWidth <= s.clientWidth && s.offsetHeight < 50)));
  }, { viewport: { width, height: 700 }, colorScheme });

  // 幅の広い文字(WCAG 1.4.12 の文字間隔 .12em と、文字を大きくした場合)でも、3つの幅がそろって収まる (#41)
  for (const [name, css] of [['文字間隔 .12em', '*{letter-spacing:.12em !important}'], ['文字間隔 .12em と 20px', '*{letter-spacing:.12em !important}html{font-size:20px}']]) for (const width of [360, 1000]) await run(`広い文字 ${width}`, async (c) => {
    const p = await open(c); await load(p, [T('a'), T('b', S('inprogress')), T('c', S('close'))]); await p.addStyleTag({ content: css }); await p.waitForTimeout(100);
    const look = await p.locator('.status').evaluateAll((x) => x.map((n) => { const r = n.getBoundingClientRect(), t = n.closest('.view').querySelector('.title').getBoundingClientRect(); return { w: r.width, fit: n.scrollWidth <= n.clientWidth, apart: t.left >= r.right || t.bottom <= r.top, inside: r.right <= innerWidth, label: n.getAttribute('aria-label'), text: n.innerText }; }));
    ok(`${name} ${width}px 状態ボタンの幅が同じで、文字が収まり、タイトルと重ならず、画面内にある`, new Set(look.map((l) => l.w)).size === 1 && look.every((l) => l.fit && l.apart && l.inside), JSON.stringify(look));
    ok(`${name} ${width}px 横にはみ出さず、読み上げと文字が変わらない`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && look.map((l) => l.label).join() === '状態 Open: a,状態 In-Progress: b,状態 Closed: c' && look.map((l) => l.text).join() === 'Open,In-Progress,Closed', JSON.stringify(look));
  }, { viewport: { width, height: 700 } });

  // ---- 絞り込み・件数・並び・一括削除・元に戻す・下書き ----
  await run('一覧', async (c) => {
    let p = await open(c); await load(p, [T('a', { ...S('close'), due: '2020-01-01' }), T('b', { ...S('inprogress'), due: '2020-01-01' }), T('c'), T('d', S('inprogress'))]);
    eq('close だけが下。open と inprogress は分けない', await all(p), 'b:inprogress c:open d:inprogress a:close');
    eq('未完了の件数と期限切れ', [await p.textContent('#count'), await p.locator('.overdue').count(), await row(p, 'b').locator('.overdue').count()], ['未完了 3件 ・ 完了 1件 ・ 期限切れ 1件', 1, 1]);
    eq('絞り込みの項目', await p.locator('.segments span').allTextContents(), ['すべて', '未完了', 'Open', 'In-Progress', 'Closed', '期限切れ']); const got = [];
    for (const n of ['すべて', '未完了', 'Open', 'In-Progress', 'Closed']) { await p.getByRole('radio', { name: n, exact: true }).check({ force: true }); got.push((await p.locator('.title').allTextContents()).join('')); }
    eq('絞り込みの結果', got, ['bcda', 'bcd', 'c', 'bd', 'a']);
    await p.getByRole('radio', { name: 'In-Progress', exact: true }).check({ force: true }); await wait(p); await shut(p); p = await open(c);
    eq('新しい絞り込みも開き直して残り、保存値は小文字のまま', [await p.getByRole('radio', { name: 'In-Progress', exact: true }).isChecked(), await p.evaluate(() => JSON.parse(localStorage.getItem('local-todo:data')).cells['settings:filter']?.v)], [true, 'inprogress']); await p.getByRole('radio', { name: 'すべて' }).check({ force: true });
    await p.click('#clear-done'); eq('一括削除は close だけ', await all(p), 'b:inprogress c:open d:inprogress'); await p.click('#undo-button'); eq('一括削除を元に戻す', await all(p), 'b:inprogress c:open d:inprogress a:close');
    await openEdit(p.locator('[aria-label="編集: d"]')); await p.fill('.edit textarea', '途中'); await p.click('[aria-label="削除: b"]'); await p.click('#undo-button'); await wait(p); await shut(p); p = await open(c);
    eq('inprogress を削除して戻し、開き直しても状態と編集の下書きが残る', [await st(p, 'b'), await p.inputValue('.edit textarea')], ['inprogress', '途中']);
    await p.locator('.edit button[type=submit]').click(); eq('編集を保存しても状態は変わらない', await st(p, 'd'), 'inprogress');
    await fillAdd(p, '#add-title', '新'); await submitAdd(p); eq('追加は open', await st(p, '新'), 'open');
  });

  // ---- 件数(#27)、保存する状態の値(#28)、空白だけのメモ(#24) ----
  await run('件数とメモ', async (c) => {
    const p = await open(c); const saved = () => p.evaluate(() => Object.fromEntries(JSON.parse(localStorage.getItem('local-todo:data')).todos.map((t) => [t.id, [t.done, t.memo]])));
    eq('TODO がないときも 0件と表示', [await p.textContent('#count'), await p.textContent('#clear-done')], ['未完了 0件 ・ 完了 0件 ・ 期限切れ 0件', '完了済みを一括削除(0件)']);
    await load(p, [T('a'), T('b', S('inprogress'))]); eq('完了がなくても「完了 0件」と表示', await p.textContent('#count'), '未完了 2件 ・ 完了 0件 ・ 期限切れ 0件');
    await load(p, [T('a', S('close')), T('b', S('close'))]); eq('完了だけのとき', [await p.textContent('#count'), await p.textContent('#clear-done')], ['未完了 0件 ・ 完了 2件 ・ 期限切れ 0件', '完了済みを一括削除(2件)']);
    await load(p, [T('a'), T('b', S('inprogress')), T('c', S('close'))]); await wait(p);
    // 保存データでは、inprogress は cells の status:<ID>、close は done で表す。画面の表記は保存しない
    const raw = await p.evaluate(() => localStorage.getItem('local-todo:data')), doc = JSON.parse(raw), done = Object.fromEntries(doc.todos.map((t) => [t.id, t.done]));
    eq('画面は Open / In-Progress / Closed、保存データは小文字の値のまま', [await p.locator('.status').allInnerTexts(), doc.cells['status:b']?.v, [done.a, done.b, done.c], /In-Progress|Closed|"Open"/.test(raw)], [['Open', 'In-Progress', 'Closed'], 'inprogress', [false, false, true], false]);
    const blank = ' \n\t\u3000 ';
    await load(p, [T('m1', { memo: blank }), T('m2', { memo: ' x ' }), T('m3', { memo: '' })]); await wait(p);
    eq('空白だけのメモは欄を出さず、内容はそのまま保存する', [await row(p, 'm1').locator('.memo').isHidden(), await row(p, 'm2').locator('.memo').isVisible(), await row(p, 'm3').locator('.memo').isHidden(), (await saved()).m1[1]], [true, true, true, blank]);
    await openEdit(p.locator('[aria-label="編集: m1"]')); eq('編集欄には空白だけのメモがそのまま入る', await p.inputValue('.edit textarea'), blank);
  });

  // ---- 2つの新版 ----
  await run('新版2つ', async (c) => {
    const a = await open(c), b = await open(c); await load(a, [T('a'), T('b')]); await wait(b); await btn(a, 'a').click(); await wait(b); const one = await st(b, 'a');
    await btn(b, 'a').click(); await openEdit(a.locator('[aria-label="編集: b"]')); await a.fill('.edit textarea', 'm'); await a.locator('.edit button[type=submit]').click(); await b.mouse.move(5, 5); await btn(b, 'b').click(); await wait(a); await wait(b);
    eq('別タブに伝わり、別の項目の変更と両立する', [one, await all(a), await all(b), await row(b, 'b').locator('.memo').textContent()], ['inprogress', 'b:inprogress a:close', 'b:inprogress a:close', 'm']);
  });

  // ---- 1.1.0 と 1.0 ----
  for (const [name, n, v] of [['1.1.0', 'old', V110], ['1.0', 'v1', V100]]) {
    await run(`${name} からの更新`, async (c) => {
      let p = await open(c, n); await load(p, [T('a'), T('b', { done: true })]); await p.locator('input[name=filter][value=open]').check({ force: true }); await fillAdd(p, '#add-title', '下書き'); await wait(p); await shut(p);
      p = await open(c); await wait(p); const kept = await p.getByRole('radio', { name: '未完了' }).isChecked(); await p.getByRole('radio', { name: 'すべて' }).check({ force: true });
      eq(`${name}: done は open / close になり、絞り込み「未完了」と下書きを引き継ぐ`, [await all(p), kept, await p.inputValue('#add-title')], ['a:open b:close', true, '下書き']);
      const f = c.downloads[0] && JSON.parse(fs.readFileSync(await c.downloads[0].path(), 'utf8'));
      eq(`${name}: 更新前のデータを1回だけ書き出す`, [c.downloads.length, c.downloads[0]?.suggestedFilename().includes(VERSION), f?.todos.map((t) => [t.id, t.done])], [1, true, [['b', true], ['a', false]]]);
    });
    await run(`${name} の絞り込み done`, async (c) => { let p = await open(c, n); await load(p, [T('a')]); await p.locator('input[name=filter][value=done]').check({ force: true }); await wait(p); await shut(p); p = await open(c); ok(`${name}: 「完了」は close に引き継ぐ`, await p.getByRole('radio', { name: 'Closed', exact: true }).isChecked()); });
    await run(`${name} と同時使用`, async (c) => {
      const a = await open(c), o = await open(c, n); await load(a, ['a', 'b', 'c', 'd'].map((t) => T(t))); await wait(o);
      for (const t of ['a', 'b', 'c', 'd']) await btn(a, t).click(); await btn(a, 'd').click(); await wait(o); await wait(o);
      eq(`${name} のタブには inprogress が未完了、close が完了に見える`, [await box(o, 'a').isChecked(), await box(o, 'd').isChecked()], [false, true]);
      await openEdit(o.locator('[aria-label="編集: a"]')); await o.fill('.edit textarea', '旧で編集'); await o.locator('.edit button[type=submit]').click(); await wait(a);
      eq(`${name} で別の項目を変えても inprogress は残る`, [await st(a, 'a'), await row(a, 'a').locator('.memo').textContent()], ['inprogress', '旧で編集']);
      await box(o, 'b').check(); await wait(a); const closed = await st(a, 'b'); await box(o, 'b').uncheck(); await wait(a); await box(o, 'd').uncheck(); await wait(a);
      eq(`${name} の完了と取り消しが反映される(取り消しは open)`, [closed, await st(a, 'b'), await st(a, 'd')], ['close', 'open', 'open']);
      await btn(a, 'b').click(); await wait(o); eq('その後の新版の変更も有効', [await st(a, 'b'), await box(o, 'b').isChecked()], ['inprogress', false]);
      await shut(a); await fillAdd(o, '#add-title', 'e'); await submitAdd(o); await o.reload(); await wait(o); await box(o, 'c').check(); await wait(o); await shut(o);
      const p = await open(c); await wait(p); eq(`${name} だけで使ってから新版で開いても、状態が残り変更も反映される`, (await all(p)).split(' ').sort(), ['a:inprogress', 'b:inprogress', 'c:close', 'd:open', 'e:open']);
      const q = await open(c); await wait(q); await shut(p); await shut(q); const r = await open(c); eq('開き直しても状態は戻らない', (await all(r)).split(' ').sort(), ['a:inprogress', 'b:inprogress', 'c:close', 'd:open', 'e:open']);
    });
  }

  // ---- JSON ----
  await run('JSON', async (c) => {
    const p = await open(c); await load(p, [T('a'), T('b', S('inprogress')), T('c', S('close'))]); const j = await exported(c, p);
    eq('書き出しに status と done の両方がある', j.todos.map((t) => [t.id, t.status, t.done]).sort(), [['a', 'open', false], ['b', 'inprogress', false], ['c', 'close', true]]);
    const old = await (await browser.newContext()).newPage(); await old.goto(`${base}old.html`); await old.waitForSelector('#main:not([hidden])'); await load(old, j.todos); eq('書き出した JSON は 1.1.0 でも読める', [await old.locator('.item').count(), await box(old, 'c').isChecked(), await box(old, 'b').isChecked()], [3, true, false]); await old.context().close();
    for (const t of ['a', 'b', 'c']) await btn(p, t).click(); await load(p, j.todos); eq('往復で元に戻る', await all(p), 'a:open b:inprogress c:close');
    await load(p, [T('a', { done: true, status: 'open' }), T('b', { done: false, status: 'close' }), T('c', { done: true, status: 'inprogress' })]); eq('食い違いは done に合わせる', await all(p), 'b:open a:close c:close');
    await load(p, [T('a'), T('b', S('inprogress')), T('c', S('inprogress'))]); await load(p, [T('a'), T('b', { memo: '旧' }), T('c', { done: true })]);
    eq('status のない JSON: 未完了なら inprogress を残し、完了なら close', [await all(p), await row(p, 'b').locator('.memo').textContent()], ['a:open b:inprogress c:close', '旧']);
    await load(p, [T('b', { status: 'open' }), T('c')]); eq('status があればそれに従い、close の項目は done:false で open になる', await all(p), 'a:open b:open c:open');
    for (const bad of ['doing', '', null, 1, 'toString']) { await load(p, [T('z', { status: bad })]); ok(`不正な状態 ${JSON.stringify(bad)} はエラーで、変更なし`, (await p.textContent('#notices')).includes('状態が正しくありません') && await p.locator('.item').count() === 3); }
  });

  ok('コンソールとページのエラーなし', errors.length === 0, errors.join(' | '));
});
