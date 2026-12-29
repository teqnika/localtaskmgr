// 「完了済みを一括削除」ボタンの位置と、最後の行が消えて同じ場所に上がってきたときの押し間違い(#62)
const { launch, appUrl, shot, eq, ok, main } = require('../lib/support');

main(async () => {
  const APP = await appUrl(); const browser = await launch(); const errors = [];
  const mk = (id, status) => ({ id, title: id, due: '', priority: 'mid', memo: '', status, done: status === 'close', createdAt: 100 - id.charCodeAt(0), categories: [] });
  const load = async (p, todos) => { await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, categories: [], todos })) }); await p.waitForTimeout(250); };
  const all = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('local-todo:data')).todos.map((t) => t.id).sort().join(''));
  const saved = (p) => p.waitForTimeout(600);
  const filter = (p, f) => p.locator(`input[name=filter][value=${f}]`).check({ force: true });
  const open = async (o) => {
    const c = await browser.newContext(o); c.setDefaultTimeout(5000); const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); }); p.on('dialog', (d) => d.accept());
    await p.goto(APP); await p.waitForSelector('#main:not([hidden])'); return p;
  };
  // 上にある要素との間隔と、右端のずれ
  const place = (p, above) => p.evaluate((s) => { const r = (q) => document.querySelector(q).getBoundingClientRect(), a = r(s), b = r('#clear-done'); return { gap: Math.round(b.top - a.bottom), right: Math.round(a.right - b.right), before: b.bottom < r('#export').top, inside: b.left >= 0 && b.right <= innerWidth, page: document.documentElement.scrollWidth <= innerWidth }; }, above);
  const WANT = { gap: 16, right: 0, before: true, inside: true, page: true };
  const center = async (l) => { await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const MESSAGE = '行が動いたため、一括削除はしていません。';

  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) {
    const tag = `${width}px ${colorScheme}`, p = await open({ viewport: { width, height: 1400 }, colorScheme });
    eq(`${tag} TODO がないときは案内の下にあり、押せない`, [await place(p, '#empty'), await p.isDisabled('#clear-done')], [WANT, true]);
    await load(p, [mk('a', 'open'), mk('b', 'open'), mk('c', 'close'), mk('d', 'close')]);
    eq(`${tag} 一覧の下に右寄せで置く`, await place(p, '#list'), WANT);
    await p.screenshot({ path: shot(`clear-done-${width}-${colorScheme}.png`), fullPage: true });
    await p.fill('#search', 'zzz');
    eq(`${tag} 条件に一致しないときは案内の下にある`, await place(p, '#empty'), WANT);
    await p.fill('#search', '');

    // 最後の行の「削除」を押した場所に一括削除のボタンが来て、続けて押した場合
    await filter(p, 'open');
    const [x, y] = await center(p.locator('#list > li').last().getByRole('button', { name: '削除' }));
    // 行の高さによらず確かめるため、行が消えた後のボタンを、押した場所に合わせる
    await p.evaluate(([px, py]) => { document.querySelector('#list').addEventListener('click', () => { const b = document.querySelector('#clear-done'), r = b.getBoundingClientRect(); b.style.transform = `translate(${px - r.right + 20}px, ${py - r.top - r.height / 2}px)`; }, { once: true }); }, [x, y]);
    await p.mouse.dblclick(x, y); await saved(p);
    eq(`${tag} 「削除」のダブルクリックでは一括削除せず、知らせる`, [await p.evaluate(([px, py]) => document.elementFromPoint(px, py)?.id, [x, y]), await all(p), await p.textContent('#message')], ['clear-done', 'acd', MESSAGE]);
    await p.evaluate(() => { document.querySelector('#clear-done').style.transform = ''; });

    await filter(p, 'all'); await p.locator('#list > li').last().getByRole('button', { name: '削除' }).focus(); await p.keyboard.press('Tab');
    const at = await p.evaluate(() => document.activeElement.id); await p.keyboard.press('Enter'); await saved(p); const left = await all(p);
    const next = await p.evaluate(() => document.activeElement.id); await p.keyboard.press('Enter'); await saved(p);
    eq(`${tag} 最後の行の次に Tab で移り、Enter で一括削除して、元に戻せる`, [at, left, next, await all(p)], ['clear-done', 'a', 'undo-button', 'acd']);
    await p.click('#clear-done'); await saved(p);
    eq(`${tag} 普通に押すと一括削除する`, await all(p), 'a');
    await p.context().close();
  }

  // タッチ: 状態を変えた行が約1秒後に消え、その直後に同じ場所をもう一度押した場合
  const p = await open({ viewport: { width: 360, height: 1400 }, hasTouch: true, isMobile: true });
  await load(p, [mk('a', 'open'), mk('b', 'inprogress'), mk('c', 'close')]); await filter(p, 'open');
  const [x, y] = await center(p.locator('#list > li[data-id=b] .status'));
  await p.evaluate(([px, py]) => {   // 行が消えた瞬間に、同じ座標でボタンを押す
    const list = document.querySelector('#list'), b = document.querySelector('#clear-done');
    new MutationObserver((_, o) => { if (list.children.length !== 1) return; o.disconnect(); b.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1, clientX: px, clientY: py })); window.__pressed = true; }).observe(list, { childList: true });
  }, [x, y]);
  await p.touchscreen.tap(x, y); await p.waitForFunction(() => window.__pressed); await saved(p);
  eq('状態を変えた行が消えた直後に同じ場所を押しても、一括削除しない', [await all(p), await p.textContent('#message')], ['abc', MESSAGE]);
  await p.waitForTimeout(1000); await p.tap('#clear-done'); await saved(p);
  eq('時間をおいて押すと一括削除する', await all(p), 'a');
  await p.context().close();

  ok('コンソールとページのエラーなし', errors.length === 0, errors.join(' | '));
});
