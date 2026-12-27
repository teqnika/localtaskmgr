// ヘッダの件数(未完了・完了・期限切れ)と、件数を押す絞り込み(#40)。時計を固定し、日付の変わり目、表示、旧版のタブも確認する
const fs = require('fs'), path = require('path');
const { FILE, launch, dirUrl, tempDir, oldVersion, eq, ok, main, fillAdd, submitAdd } = require('../lib/support');

main(async () => {
  const dir = tempDir('counts');
  fs.copyFileSync(FILE, path.join(dir, 'new.html'));
  const OLDS = ['1.0', '1.1.0', '1.2.1', '1.3.0'];
  for (const v of OLDS) fs.copyFileSync(oldVersion(v), path.join(dir, `old-${v}.html`));   // 同じ保存先を共有する
  const base = await dirUrl(dir);
  const browser = await launch(); const errors = [];
  const NOON = '2026-12-25T12:00:00+09:00';
  const run = async (name, fn, o = {}, at = NOON) => {
    const c = await browser.newContext({ timezoneId: 'Asia/Tokyo', viewport: { width: 1000, height: 700 }, ...o }); c.setDefaultTimeout(5000);
    c.on('page', (p) => { p.on('dialog', (d) => d.accept()); p.on('pageerror', (e) => errors.push(`${name}: ${e}`)); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(`${name}: ${m.text()}`); }); });
    try { await c.clock.install({ time: new Date(at) }); await fn(c); } catch (e) { ok(`${name}: 途中で止まらない`, false, String(e.message).split('\n')[0]); }
    await c.close();
  };
  const open = async (c, n = 'new') => { const p = await c.newPage(); await p.goto(`${base}${n}.html`); await p.waitForSelector('#main:not([hidden])'); return p; };
  const shut = async (p) => { const d = p.waitForEvent('close'); await p.close({ runBeforeUnload: true }); await d; };
  const T = (id, o = {}) => ({ id, title: id, due: '', priority: 'mid', memo: '', done: false, createdAt: 100 - id.charCodeAt(0), categories: [], ...o });
  const S = (t) => ({ status: t, done: t === 'close' });
  const load = async (p, todos) => { await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, categories: [], todos })) }); await p.waitForTimeout(250); };
  const saved = (p) => p.waitForTimeout(600);
  const counts = (p) => p.textContent('#count');
  const btn = (p, f) => p.locator(`#count button[data-filter="${f}"]`);
  const pressed = (p) => p.locator('#count button').evaluateAll((x) => x.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.filter));
  const radio = (p) => p.locator('input[name=filter]:checked').getAttribute('value');
  const titles = async (p) => (await p.locator('#list .title').allTextContents()).sort().join('');
  const stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('local-todo:data')).cells['settings:filter']?.v);
  const weight = (p, f) => btn(p, f).evaluate((b) => Number(getComputedStyle(b).fontWeight));
  const color = (p, f) => btn(p, f).evaluate((b) => getComputedStyle(b).color);
  // 今日(2026-12-25)に対して: a 昨日、b 今日、c 期限なし、d 期限切れの In-Progress、e 期限切れの完了、f 明日
  const SET = [T('a', { due: '2026-12-24' }), T('b', { due: '2026-12-25' }), T('c'), T('d', { ...S('inprogress'), due: '2026-12-20' }), T('e', { ...S('close'), due: '2026-12-20' }), T('f', { due: '2026-12-26' })];
  const ALL3 = '未完了 5件 ・ 完了 1件 ・ 期限切れ 2件';

  // ---- 件数 ----
  await run('件数', async (c) => {
    const p = await open(c);
    eq('TODO がなくても3つの件数が出て、強調しない', [await counts(p), await weight(p, 'overdue') < 600], ['未完了 0件 ・ 完了 0件 ・ 期限切れ 0件', true]);
    await load(p, SET);
    eq('期限切れは、未完了のうち期限が今日より前(昨日と In-Progress を数え、今日・期限なし・明日・完了済みは数えない)', await counts(p), ALL3);
    eq('件数は button で、data-filter と aria-pressed(押していない間は false)がある', await p.locator('#count button').evaluateAll((x) => x.map((b) => [b.dataset.filter, b.textContent, b.getAttribute('aria-pressed')])), [['open', '未完了 5件', 'false'], ['done', '完了 1件', 'false'], ['overdue', '期限切れ 2件', 'false']]);
    eq('区切りの「・」は aria-hidden の span で、button の外にある', await p.evaluate(() => { const s = [...document.querySelectorAll('#count .sep')]; return [s.length, s.every((e) => e.tagName === 'SPAN' && e.getAttribute('aria-hidden') === 'true' && e.textContent.trim() === '・' && !e.closest('button')), document.querySelectorAll('#count button *').length]; }), [2, true, 0]);
    eq('強調: 1件以上なら太字で、色も他の件数と違う(他は太字でない)', [await weight(p, 'overdue') >= 700, await weight(p, 'open') < 600, await weight(p, 'done') < 600, await color(p, 'overdue') !== await color(p, 'open')], [true, true, true, true]);
  });
  await run('件数の境界: 今日・期限なし・完了済み', async (c) => {
    const p = await open(c); await load(p, [T('x', { due: '2026-12-25' }), T('y'), T('z', { ...S('close'), due: '2020-01-01' })]);
    eq('今日が期限・期限なし・完了済みの期限切れは数えず、強調しない', [await counts(p), await weight(p, 'overdue') < 600, await color(p, 'overdue') === await color(p, 'open')], ['未完了 2件 ・ 完了 1件 ・ 期限切れ 0件', true, true]);
  });
  await run('件数の境界: In-Progress と昨日', async (c) => {
    const p = await open(c); await load(p, [T('x', { ...S('inprogress'), due: '2026-12-24' })]);
    eq('In-Progress の期限切れは数え、強調する', [await counts(p), await weight(p, 'overdue') >= 700], ['未完了 1件 ・ 完了 0件 ・ 期限切れ 1件', true]);
  });

  // ---- クリックと連動 ----
  await run('クリックで絞り込み', async (c) => {
    const p = await open(c); await load(p, SET);
    eq('既定は「すべて」で、押された件数はない', [await radio(p), await pressed(p), await titles(p)], ['all', [], 'abcdef']);
    const want = { open: 'abcdf', done: 'e', overdue: 'ad' };
    for (const f of ['open', 'done', 'overdue']) {
      await btn(p, f).click();
      eq(`${f} を押す: 絞り込みとラジオと aria-pressed が連動し、保存される`, [await radio(p), await pressed(p), await titles(p), await stored(p)], [f, [f], want[f], f]);
      eq(`${f} を押す: 押した件数は太字で、件数は変わらない`, [await weight(p, f) >= 700, await counts(p)], [true, ALL3]);
      await btn(p, f).click();
      eq(`${f} をもう一度押すと「すべて」に戻る`, [await radio(p), await pressed(p), await titles(p), await stored(p)], ['all', [], 'abcdef', 'all']);
    }
    await btn(p, 'open').click(); await btn(p, 'overdue').click();
    eq('絞り込み中に別の件数を押すと、その条件に切り替わる(戻らない)', [await radio(p), await pressed(p), await titles(p)], ['overdue', ['overdue'], 'ad']);
    await p.locator('input[name=filter][value=done]').check({ force: true });
    eq('ラジオで選ぶと aria-pressed も連動する', [await pressed(p), await titles(p)], [['done'], 'e']);
    await p.getByRole('radio', { name: '期限切れ', exact: true }).check({ force: true });
    eq('ラジオの「期限切れ」で件数のボタンも押された状態になる', [await radio(p), await pressed(p), await titles(p), await stored(p)], ['overdue', ['overdue'], 'ad', 'overdue']);
    await p.locator('input[name=filter][value=status-open]').check({ force: true });
    eq('件数にない条件(Open だけ)では、どの件数も押された状態にならない', [await pressed(p), await titles(p)], [[], 'abcf']);
    await p.locator('input[name=filter][value=inprogress]').check({ force: true }); await btn(p, 'open').click(); await btn(p, 'open').click();
    eq('件数にない条件の後に押しても、押して戻すと「すべて」になる', [await radio(p), await titles(p)], ['all', 'abcdef']);
  });

  await run('キーボード', async (c) => {
    const p = await open(c); await load(p, SET);
    await p.evaluate(() => document.activeElement.blur()); const seq = [];
    for (let i = 0; i < 3; i++) { await p.keyboard.press('Tab'); seq.push(await p.evaluate(() => document.activeElement.dataset.filter ?? document.activeElement.tagName)); }
    eq('Tab で 未完了 → 完了 → 期限切れ の順に移る', seq, ['open', 'done', 'overdue']);
    await p.keyboard.press('Enter');
    eq('Enter で期限切れに絞り込み、フォーカスは残る', [await radio(p), await pressed(p), await titles(p), await p.evaluate(() => document.activeElement.dataset.filter)], ['overdue', ['overdue'], 'ad', 'overdue']);
    await p.keyboard.press('Space');
    eq('Space で押し直すと「すべて」に戻る', [await radio(p), await pressed(p), await titles(p)], ['all', [], 'abcdef']);
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Space');
    eq('Space で完了に絞り込める', [await radio(p), await pressed(p), await titles(p)], ['done', ['done'], 'e']);
    await p.keyboard.press('Enter');
    eq('Enter で戻せる', [await radio(p), await pressed(p)], ['all', []]);
    await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Enter');
    eq('未完了も Enter で絞り込める', [await radio(p), await titles(p)], ['open', 'abcdf']);
  });

  await run('再読み込み', async (c) => {
    let p = await open(c); await load(p, SET); await btn(p, 'overdue').click(); await saved(p);
    await p.reload(); await p.waitForSelector('#main:not([hidden])');
    eq('再読み込み後も絞り込みが保たれ、件数のボタンとラジオも合う', [await radio(p), await pressed(p), await titles(p), await counts(p)], ['overdue', ['overdue'], 'ad', ALL3]);
    await shut(p); p = await open(c);
    eq('タブを開き直しても保たれる', [await radio(p), await pressed(p), await titles(p)], ['overdue', ['overdue'], 'ad']);
    await btn(p, 'overdue').click(); await saved(p); await p.reload(); await p.waitForSelector('#main:not([hidden])');
    eq('「すべて」に戻した状態も保たれる', [await radio(p), await pressed(p)], ['all', []]);
  });

  // ---- 日付の変わり目 ----
  await run('日付が変わる', async (c) => {
    const p = await open(c); await load(p, SET); await btn(p, 'overdue').click();
    eq('変わる前: 期限が今日の b は期限切れでない', [await counts(p), await titles(p)], [ALL3, 'ad']);
    await c.clock.runFor(40000);
    eq('日付が変わると、件数と絞り込み結果が更新される(今日が期限だった b が加わる)', [await counts(p), await titles(p), await radio(p), await pressed(p)], ['未完了 5件 ・ 完了 1件 ・ 期限切れ 3件', 'abd', 'overdue', ['overdue']]);
    eq('更新後も強調のまま', await weight(p, 'overdue') >= 700, true);
  }, {}, '2026-12-25T23:59:40+09:00');

  // ---- 表示 ----
  const BIG = [...Array(999)].map((_, i) => T(`o${i}`, { due: '2026-12-01' })).concat([...Array(999)].map((_, i) => T(`d${i}`, { ...S('close') })));
  const measure = (p) => p.evaluate(() => {
    const lum = (v) => { const [r, g, b] = v.match(/[\d.]+/g).slice(0, 3).map((n) => { n /= 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const bg = (n) => { for (; n; n = n.parentElement) { const v = getComputedStyle(n).backgroundColor, m = v.match(/[\d.]+/g); if (m.length < 4 || Number(m[3]) > 0) return v; } return 'rgb(255, 255, 255)'; };
    const ratio = (n) => { const [a, b] = [lum(getComputedStyle(n).color), lum(bg(n))].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
    const box = document.querySelector('#count'), r = box.getBoundingClientRect();
    const buttons = [...box.querySelectorAll('button')].map((b) => { const q = b.getBoundingClientRect(); return { text: b.textContent, contrast: ratio(b), fit: b.scrollWidth <= b.clientWidth, h: q.height, inside: q.left >= 0 && q.right <= innerWidth }; });
    // 区切りは前の件数と同じ行にあり、行頭に来ない
    const seps = [...box.querySelectorAll('.sep')].map((s) => { const q = s.getBoundingClientRect(), b = s.parentElement.querySelector('button').getBoundingClientRect(); return { contrast: ratio(s), sameLine: q.top < b.bottom && q.bottom > b.top && q.left >= b.right - 1 }; });
    const lines = new Set([...box.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().top))).size;
    return { page: document.documentElement.scrollWidth - innerWidth, box: r.right <= innerWidth + 0.5 && box.scrollWidth <= box.clientWidth, buttons, seps, lines, text: box.textContent };
  });
  const sound = (m) => m.page <= 0 && m.box && m.buttons.every((b) => b.contrast >= 4.5 && b.fit && b.inside && b.h >= 24) && m.seps.length === 2 && m.seps.every((s) => s.contrast >= 4.5 && s.sameLine);
  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) {
    await run(`表示 ${width} ${colorScheme}`, async (c) => {
      const tag = `${width}px ${colorScheme}`, p = await open(c); await load(p, SET);
      const m = await measure(p);
      ok(`${tag} 件数と区切りが横にはみ出さず、区切りは行頭に来ず、コントラスト比 4.5:1 以上(期限切れ強調あり)`, sound(m), JSON.stringify(m));
      if (width === 1000) ok(`${tag} 件数が1行に収まる`, m.lines === 1, JSON.stringify(m));
      const states = [];
      for (const f of ['open', 'overdue', 'done']) { await btn(p, f).click(); states.push([f, sound(await measure(p))]); }
      ok(`${tag} 押した状態(各件数)でも、はみ出さず、コントラスト比 4.5:1 以上`, states.every(([, s]) => s), JSON.stringify(states));
      ok(`${tag} 絞り込みの文字が収まり、横にはみ出さない`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.segments span')].every((s) => s.scrollWidth <= s.clientWidth && s.offsetHeight < 50)));
      const rows = await p.locator('.segments label').evaluateAll((x) => { const t = [...new Set(x.map((l) => Math.round(l.getBoundingClientRect().top)))]; return t.map((y) => x.filter((l) => Math.round(l.getBoundingClientRect().top) === y).length); });
      eq(`${tag} 絞り込みは ${width <= 699 ? '3つずつ2行' : '1行'}`, rows, width <= 699 ? [3, 3] : [6]);
      if (width <= 699) {   // フォーカス枠(offset 2px + 太さ3px)が隣の label に隠れない
        await p.locator('.segments input').first().focus(); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab');
        // 枠は当たり判定を持たないため、描く順(z-index)で比べる。隣は auto(0 扱い)
        const hit = await p.evaluate(() => { const l = document.activeElement.closest('label'), z = (e) => Number(getComputedStyle(e).zIndex) || 0; return { focused: document.activeElement.matches(':focus-visible'), z: z(l), next: z(l.nextElementSibling) }; });
        ok(`${tag} キーボードのフォーカス枠が、隣の label より手前に描かれる`, hit.focused && hit.z > hit.next, JSON.stringify(hit));
        // 通知を絞り込みに重ねても、フォーカスした label は通知より手前に出ない
        const top = await p.evaluate(() => {
          const d = document.getElementById('dock'), n = document.createElement('div');
          n.className = 'store-notice'; n.textContent = '重なり確認用'; n.style.minHeight = '560px';
          d.querySelector('.dock-notices').append(n); d.style.maxHeight = 'none';
          const r = document.activeElement.closest('label').getBoundingClientRect();
          return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('.dock');
        });
        ok(`${tag} 通知が絞り込みに重なるとき、フォーカスした label より通知が手前にある`, top);
      }
    }, { viewport: { width, height: 700 }, colorScheme });
    await run(`大きな件数 ${width} ${colorScheme}`, async (c) => {
      const tag = `${width}px ${colorScheme}`, p = await open(c); await load(p, BIG); await p.waitForTimeout(500);
      const m = await measure(p);
      eq(`${tag} 999件でも3つとも表示される`, m.text, '未完了 999件 ・ 完了 999件 ・ 期限切れ 999件');
      ok(`${tag} 999件で折り返しても、はみ出さず、区切りは行頭に来ない`, sound(m), JSON.stringify(m));
    }, { viewport: { width, height: 700 }, colorScheme });
  }
  await run('絞り込みの折り返しの境界', async (c) => {
    const p = await open(c); const got = [];
    for (const w of [699, 700, 360, 320]) {
      await p.setViewportSize({ width: w, height: 700 });
      got.push([w, await p.locator('.segments label').evaluateAll((x) => new Set(x.map((l) => Math.round(l.getBoundingClientRect().top))).size), await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)]);
    }
    eq('699px 以下は2行、700px 以上は1行で、320px でもはみ出さない', got, [[699, 2, true], [700, 1, true], [360, 2, true], [320, 2, true]]);
  });

  // ---- 旧版のタブ(overdue は旧版の知らない絞り込み値) ----
  for (const v of OLDS) await run(`${v} のタブ`, async (c) => {
    let p = await open(c); await load(p, SET); await btn(p, 'overdue').click(); await saved(p);
    const o = await open(c, `old-${v}`); await o.waitForTimeout(500);
    eq(`${v}: overdue の設定を読んでも「すべて」で表示する`, [await radio(o), await titles(o)], ['all', 'abcdef']);
    await fillAdd(o, '#add-title', '旧で追加'); await submitAdd(o); await o.waitForTimeout(800);
    // 旧版が設定を保存すると、絞り込みは all に上書きされる(データは失われない)
    await o.locator('input[name=filter][value=open]').check({ force: true }); await o.locator('input[name=filter][value=all]').check({ force: true }); await o.waitForTimeout(800);
    await shut(o); await shut(p); p = await open(c); await p.waitForTimeout(500);
    const want = ['a', 'b', 'c', 'd', 'e', 'f', '旧で追加'].sort().join('');
    eq(`${v}: 旧版が保存した後も、データは失われず、旧版で足した TODO も残る(絞り込みは all)`, [await radio(p), await titles(p), await counts(p)], ['all', want, '未完了 6件 ・ 完了 1件 ・ 期限切れ 2件']);
    eq(`${v}: 期限と状態も元のまま`, await p.locator('#list > li').evaluateAll((x) => Object.fromEntries(x.map((e) => [e.querySelector('.title').textContent, [e.querySelector('.status').dataset.status, e.querySelector('.meta')?.textContent.includes('期限切れ') ?? false]]).sort((m, n) => (m[0] < n[0] ? -1 : 1)))),
      { a: ['open', true], b: ['open', false], c: ['open', false], d: ['inprogress', true], e: ['close', false], f: ['open', false], 旧で追加: ['open', false] });
  });

  ok('コンソールとページのエラーなし', errors.length === 0, errors.join(' | '));
});
