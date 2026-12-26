// 「TODO を追加」の入力画面(モーダル)。開き方、閉じ方、フォーカス、入力と下書きの保持、背景の操作、狭い画面と低い画面
const { launch, appUrl, shot, eq, ok, main } = require('../lib/support');

main(async () => {
  const APP = await appUrl();
  const browser = await launch(); const errors = [], requests = [];
  const ctx = async (o = {}) => {
    const c = await browser.newContext({ viewport: { width: 1000, height: 700 }, ...o }); c.setDefaultTimeout(5000);
    c.on('page', (p) => { p.on('dialog', (d) => d.accept()); p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); }); p.on('request', (r) => { if (r.url() !== APP && !r.url().startsWith('blob:')) requests.push(r.url()); }); });
    return c;
  };
  const open = async (c) => { const p = await c.newPage(); await p.goto(APP); await p.waitForSelector('#main:not([hidden])'); return p; };
  const shut = async (p) => { const d = p.waitForEvent('close'); await p.close({ runBeforeUnload: true }); await d; };
  const run = async (name, fn, o) => { const c = await ctx(o); try { await fn(c); } catch (e) { ok(`${name}: 途中で止まらない`, false, String(e.message).split('\n')[0]); } await c.close(); };
  const T = (id, o = {}) => ({ id, title: id, due: '', priority: 'mid', memo: '', done: false, createdAt: 100 - id.length, categories: [], ...o });
  const load = async (p, todos, categories = []) => { await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, categories, todos })) }); await p.waitForTimeout(250); };
  const isOpen = (p) => p.evaluate(() => document.querySelector('#add-dialog').open);
  const active = (p) => p.evaluate(() => document.activeElement.id || document.activeElement.getAttribute('aria-label') || document.activeElement.tagName);
  const titles = async (p) => (await p.locator('#list .title').allTextContents()).sort();
  const fields = (p) => p.evaluate(() => [...['#add-title', '#add-due', '#add-priority'].map((q) => document.querySelector(q).value), [...document.querySelectorAll('#add-categories input:checked')].length]);

  await run('開く・閉じる', async (c) => {
    const p = await open(c); await load(p, [T('a'), T('b')], [{ id: 'k', name: '仕事', color: 'blue' }]);
    eq('起動時は開かない', [await isOpen(p), await p.getByRole('dialog').count()], [false, 0]);
    await p.click('#add-open');
    eq('ボタンで開き、タイトル欄にフォーカスする', [await isOpen(p), await active(p)], [true, 'add-title']);
    eq('開いた画面の名前は「TODO を追加」で、モーダルとして扱われる', [await p.getByRole('dialog', { name: 'TODO を追加', exact: true }).count(), await p.evaluate(() => document.querySelector('#add-dialog').matches(':modal'))], [1, true]);
    await p.keyboard.type('入力'); await p.fill('#add-due', '2027-05-06'); await p.selectOption('#add-priority', 'high'); await p.locator('#add-categories input').first().check();
    const typed = await fields(p);
    await p.keyboard.press('Escape');
    eq('Esc で閉じ、入力は残り、フォーカスは「TODO を追加」に戻る', [await isOpen(p), await fields(p), await active(p), await titles(p)], [false, typed, 'add-open', ['a', 'b']]);
    await p.keyboard.press('Enter');
    eq('戻ったフォーカスから Enter でもう一度開き、入力が残っている', [await isOpen(p), await active(p), await fields(p)], [true, 'add-title', typed]);
    await p.click('#add-cancel');
    eq('キャンセルで閉じ、入力は残り、フォーカスは戻る', [await isOpen(p), await fields(p), await active(p)], [false, typed, 'add-open']);
    await p.focus('[aria-label="編集: a"]'); await p.keyboard.press('n');
    eq('n キーで開く', [await isOpen(p), await active(p), await p.inputValue('#add-title')], [true, 'add-title', '入力']);
    await p.keyboard.press('Escape'); eq('閉じると、開く前にフォーカスしていた要素に戻る', await active(p), '編集: a');
    await p.keyboard.press('n'); await p.press('#add-title', 'Enter');
    eq('追加すると閉じ、入力欄は空に戻り、フォーカスは開く前の要素に戻る', [await isOpen(p), await titles(p), await p.inputValue('#add-title'), await active(p)], [false, ['a', 'b', '入力'], '', '編集: a']);
    await p.click('#add-open'); await p.click('#add-form button[type=submit]');
    eq('空欄で追加すると開いたままエラーを出す', [await isOpen(p), (await p.textContent('#add-error')) !== '', await titles(p)], [true, true, ['a', 'b', '入力']]);
    await p.fill('#add-title', ' \u3000 '); await p.press('#add-title', 'Enter');
    eq('空白だけでも開いたままエラーを出す', [await isOpen(p), (await p.textContent('#add-error')) !== '', await titles(p)], [true, true, ['a', 'b', '入力']]);
    // エラーを出したまま閉じて開き直すと、エラーは消え、入力途中の内容は残る
    const invalid = () => p.evaluate(() => ['#add-title', '#add-due'].map((q) => document.querySelector(q).getAttribute('aria-invalid')));
    for (const how of ['キャンセル', 'Esc']) {
      await p.fill('#add-title', ''); await p.fill('#add-due', '2027-08-09'); await p.selectOption('#add-priority', 'low'); await p.press('#add-title', 'Enter');
      const shown = [await isOpen(p), (await p.textContent('#add-error')) !== '', (await invalid())[0]]; const kept = await fields(p);
      if (how === 'Esc') await p.keyboard.press('Escape'); else await p.click('#add-cancel');
      await p.click('#add-open');
      eq(`(前提)空欄で追加するとエラー文と aria-invalid が付く(${how})`, shown, [true, true, 'true']);
      eq(`エラーを出したまま${how}で閉じて開き直すと、エラー文は空で aria-invalid も付かず、入力途中の内容は残る`, [await p.textContent('#add-error'), (await invalid()).map((v) => v === null || v === 'false'), await fields(p)], ['', [true, true], kept]);
    }
    await p.fill('#add-title', '直した'); await p.press('#add-title', 'Enter');
    eq('直して追加すると閉じる', [await isOpen(p), await titles(p)], [false, ['a', 'b', '入力', '直した']]);
  });

  const alpha = {};
  for (const colorScheme of ['light', 'dark']) await run(`背景の暗さ ${colorScheme}`, async (c) => {
    const p = await open(c); await p.click('#add-open');
    alpha[colorScheme] = await p.evaluate(() => { const m = getComputedStyle(document.querySelector('#add-dialog'), '::backdrop').backgroundColor.match(/[\d.]+/g).map(Number); return m.length === 4 ? [m.slice(0, 3), m[3]] : [m, 1]; });
  }, { colorScheme });
  eq('モーダルの背景(::backdrop)は黒で、ダークではライトより暗い(ライト 0.45、ダーク 0.65)', [alpha.light?.[0], alpha.dark?.[0], alpha.light?.[1], alpha.dark?.[1], alpha.dark?.[1] > alpha.light?.[1]], [[0, 0, 0], [0, 0, 0], 0.45, 0.65, true]);

  await run('背景の操作', async (c) => {
    const p = await open(c); await load(p, [T('a'), T('b')]); await p.click('#add-open');
    const status = () => p.locator('[data-id=a] .status').getAttribute('data-status');
    const at = await p.locator('[data-id=a] .status').boundingBox();
    const hit = await p.evaluate(([x, y]) => document.querySelector('#add-dialog').contains(document.elementFromPoint(x, y)) || document.elementFromPoint(x, y) === document.querySelector('#add-dialog'), [at.x + at.width / 2, at.y + at.height / 2]);
    await p.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    eq('開いている間、背景の状態ボタンは押せず、背景を押しても閉じない', [hit, await status(), await isOpen(p)], [true, 'open', true]);
    const seen = new Set(); for (let i = 0; i < 20; i++) { await p.keyboard.press('Tab'); seen.add(await p.evaluate(() => (document.querySelector('#add-dialog').contains(document.activeElement) ? 'in' : document.activeElement === document.body ? 'body' : `外: ${document.activeElement.id || document.activeElement.tagName}`))); }
    for (let i = 0; i < 5; i++) { await p.keyboard.press('Shift+Tab'); seen.add(await p.evaluate(() => (document.querySelector('#add-dialog').contains(document.activeElement) ? 'in' : document.activeElement === document.body ? 'body' : `外: ${document.activeElement.id || document.activeElement.tagName}`))); }
    eq('Tab と Shift+Tab で背景の要素に移らない', [...seen].filter((x) => x.startsWith('外')), []);
    eq('背景の要素は操作できない(inert)', await p.evaluate(() => { const s = document.querySelector('#search'); s.focus(); return document.activeElement === s; }), false);
    await p.keyboard.press('Escape'); await p.locator('[data-id=a] .status').click();
    eq('閉じた後は背景を操作できる', await status(), 'inprogress');
  });

  await run('下書き', async (c) => {
    let p = await open(c); await p.click('#add-open'); await p.fill('#add-title', '途中'); await p.selectOption('#add-priority', 'low'); await p.waitForTimeout(600); await shut(p);
    p = await open(c);
    eq('起動時に下書きを復元しても自動では開かない', [await isOpen(p), (await p.textContent('#message')).includes('復元'), await p.inputValue('#add-title'), await p.inputValue('#add-priority')], [false, true, '途中', 'low']);
    await p.keyboard.press('n'); eq('開くと復元した内容がある', [await isOpen(p), await p.inputValue('#add-title')], [true, '途中']);
    await p.keyboard.press('Escape'); await p.reload(); await p.waitForSelector('#main:not([hidden])');
    eq('Esc で閉じても下書きは消えない', [await isOpen(p), await p.inputValue('#add-title')], [false, '途中']);
    await p.click('#add-open'); await p.press('#add-title', 'Enter'); await p.waitForTimeout(600); await shut(p); p = await open(c);
    eq('追加した後は下書きが残らない', [await p.inputValue('#add-title'), await p.textContent('#message')], ['', '']);
  });

  // 狭い画面と低い画面。カテゴリが多く、名前が長い場合
  const many = Array.from({ length: 12 }, (_, i) => ({ id: 'k' + i, name: i === 0 ? 'とても長いカテゴリ名'.repeat(5) : i === 1 ? 'x'.repeat(70) : 'カテゴリ' + i, color: 'blue' }));
  for (const [w, h] of [[360, 640], [360, 300], [1000, 700], [1000, 300]]) for (const colorScheme of ['light', 'dark']) await run(`表示 ${w}x${h} ${colorScheme}`, async (c) => {
    const tag = `${w}x${h} ${colorScheme}`; const p = await open(c); await load(p, [T('a')], many); await p.click('#add-open');
    const g = await p.evaluate(() => {
      const d = document.querySelector('#add-dialog'), r = d.getBoundingClientRect();
      const lum = (v) => { const [x, y, z] = v.match(/[\d.]+/g).map((n) => { n /= 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * x + 0.7152 * y + 0.0722 * z; };
      const bg = lum(getComputedStyle(d).backgroundColor);
      const contrast = Math.min(...['#add-heading', '#add-form .field > span', '#add-cancel'].map((q) => { const t = lum(getComputedStyle(document.querySelector(q)).color); return (Math.max(t, bg) + 0.05) / (Math.min(t, bg) + 0.05); }));
      const inside = [...d.querySelectorAll('input, select, button, label')].every((e) => { const b = e.getBoundingClientRect(); return b.left >= r.left - 0.5 && b.right <= r.right + 0.5; });
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, wide: document.documentElement.scrollWidth, sx: d.scrollWidth - d.clientWidth, sy: d.scrollHeight - d.clientHeight, inside, contrast, overflowY: getComputedStyle(d).overflowY };
    });
    ok(`${tag}: 画面内に収まり、横にはみ出さない`, g.left >= 0 && g.right <= w && g.top >= 0 && g.bottom <= h && g.wide <= w && g.sx <= 0 && g.inside, JSON.stringify(g));
    ok(`${tag}: 文字のコントラスト比 4.5:1 以上(${g.contrast.toFixed(2)})`, g.contrast >= 4.5);
    if (h === 300) ok(`${tag}: 入りきらない分は画面の中でスクロールできる`, g.sy > 0 && /auto|scroll/.test(g.overflowY), JSON.stringify(g));
    await p.screenshot({ path: shot(`add-dialog-${w}x${h}-${colorScheme}.png`) });
    // 低い画面でも、ホイールで「追加」まで届き、押せる
    await p.fill('#add-title', '低い画面'); const box = await p.locator('#add-dialog').boundingBox(); await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.wheel(0, 2000); await p.waitForTimeout(200);
    const b = await p.locator('#add-form button[type=submit]').boundingBox(); const reach = await p.evaluate(([x, y]) => document.elementFromPoint(x, y) === document.querySelector('#add-form button[type=submit]'), [b.x + b.width / 2, b.y + b.height / 2]);
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    eq(`${tag}: スクロールして「追加」を押せる`, [reach, b.y + b.height <= h, await isOpen(p), await titles(p)], [true, true, false, ['a', '低い画面']]);
  }, { viewport: { width: w, height: h }, colorScheme });

  ok('コンソールとページのエラーなし', errors.length === 0, errors.join(' | '));
  ok('外部通信なし', requests.length === 0, requests.join(' | '));
});
