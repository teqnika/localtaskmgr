// 保存データの使用量の表示と、localStorage が上限の目安の80%を超えたときの注意(#65)
const { launch, appUrl, shot, eq, ok, main, fillAdd, submitAdd } = require('../lib/support');

main(async () => {
  const APP = await appUrl(); const browser = await launch(); const errors = [];
  const LIMIT = 5 * 1024 * 1024, WARN = LIMIT * 0.8;
  const DB_NOTE = '概算。ほかの HTML ファイルの分を含むことがあります)';
  const OWN = '注意: localStorage の使用量が、上限の目安の80%を超えています。上限に達すると、localStorage に保存できなくなります。JSON に書き出してから、不要な TODO を削除してください。';
  const OTHER = '注意: localStorage の使用量が、上限の目安の80%を超えています。上限に達すると、localStorage に保存できなくなります。ほかの HTML ファイルのデータが大半を占めています。念のため、JSON に書き出してください。';
  const context = async (o, init) => { const c = await browser.newContext(o); c.setDefaultTimeout(8000); if (init) await c.addInitScript(init); return c; };
  const open = async (c) => {
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (/error|warning/.test(m.type())) errors.push(m.text()); }); p.on('dialog', (d) => d.accept());
    await p.goto(APP); await p.waitForSelector('#main:not([hidden])'); await settle(p); return p;
  };
  const settle = (p) => p.waitForTimeout(900);
  const read = (p) => p.evaluate(() => ['local', 'db', 'warning'].map((k) => document.querySelector(`#usage-${k}`).textContent));
  // 大量のデータは保存に時間がかかるため、期待する値になるまで待ってから比べる
  const soon = async (name, get, want) => { let got; for (const end = Date.now() + 10000; ;) { got = await get(); if (JSON.stringify(got) === JSON.stringify(want) || Date.now() > end) break; await new Promise((r) => setTimeout(r, 100)); } eq(name, got, want); };
  const add = async (p, t) => { await fillAdd(p, '#add-title', t); await submitAdd(p); };
  const load = async (p, memo) => { await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, categories: [], todos: [{ id: 'big', title: '大きい', due: '', priority: 'mid', memo, status: 'open', done: false, createdAt: 1, categories: [] }] })) }); await settle(p); };
  // localStorage の合計(文字数)を、別のファイルのキーで ちょうど n にする
  const fill = async (p, n) => { await p.evaluate((want) => { localStorage.removeItem('other'); let t = 0; for (const k of Object.keys(localStorage)) t += k.length + localStorage[k].length; localStorage.setItem('other', 'x'.repeat(want - t - 5)); }, n); };
  const refresh = async (p) => { await p.evaluate(() => dispatchEvent(new StorageEvent('storage', { key: 'other' }))); await settle(p); };

  {
    const c = await context(), p = await open(c);
    const [local, db, warning] = await read(p);
    eq('少ないときの localStorage と注意', [local, warning], ['localStorage: 1 KB 未満(上限の目安 約 5 MB)', '']);
    ok('IndexedDB はブラウザの概算を表示する', /^IndexedDB: 約 \d+ KB\(ブラウザによる概算。/.test(db) && db.endsWith(DB_NOTE), db);

    const q = await open(c);
    await load(p, 'あ'.repeat(100 * 1024));
    const chars = await p.evaluate(() => Object.keys(localStorage).reduce((n, k) => n + k.length + localStorage[k].length, 0));
    await soon('保存すると更新し、1文字を1バイトと数える', async () => (await read(p))[0], `localStorage: 約 ${Math.round(chars / 1024)} KB(上限の目安 約 5 MB)`);
    await soon('別のタブの表示も更新する', async () => (await read(q))[0], (await read(p))[0]);
    await p.click('[aria-label="削除: 大きい"]'); await settle(p);
    await soon('削除すると減る', async () => (await read(p))[0], 'localStorage: 1 KB 未満(上限の目安 約 5 MB)');
    await q.close();

    await fill(p, WARN); await refresh(p);
    await soon('ちょうど80%では注意を出さず、ほかの HTML ファイルの分を含めた合計を示す', () => read(p).then((r) => [r[0], r[2]]), ['localStorage: 1 KB 未満(ほかの HTML ファイルの分を含めると約 4.0 MB。上限の目安 約 5 MB)', '']);
    await fill(p, WARN + 1); await refresh(p);
    await soon('80%を超えると注意を出す(ほかの HTML ファイルが大半)', async () => (await read(p))[2], OTHER);
    await p.reload(); await p.waitForSelector('#main:not([hidden])'); await settle(p);
    await soon('開き直しても注意を出す', async () => (await read(p))[2], OTHER);
    await p.evaluate(() => localStorage.removeItem('other')); await refresh(p);
    await soon('減ると注意を消す', async () => (await read(p))[2], '');

    await load(p, 'x'.repeat(4.3 * 1024 * 1024));
    await soon('このツールの分で80%を超えたとき', () => read(p).then((r) => [r[0], r[2]]), ['localStorage: 約 4.3 MB(上限の目安 約 5 MB)', OWN]);
    await c.close();
  }
  {
    const c = await context(), p = await open(c);
    await fill(p, LIMIT); await add(p, 'x'.repeat(2000)); await settle(p);
    await soon('上限に達して localStorage に書けないときも表示し、TODO は IndexedDB に残る', async () => [(await read(p))[2], await p.isVisible('#store-notice')], [OTHER, true]);
    await p.reload(); await p.waitForSelector('#main:not([hidden])');
    eq('開き直しても TODO が残る', await p.locator('#list > li').count(), 1);
    await c.close();
  }
  for (const [name, init, want] of [
    ['localStorage が使えない', () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('x', 'SecurityError'); } }); }, [/^localStorage: 使えないため、表示できません$/, /^IndexedDB: 約 /]],
    ['IndexedDB が使えない', () => { indexedDB.open = () => { throw new DOMException('x', 'InvalidStateError'); }; }, [/^localStorage: 1 KB 未満/, /^IndexedDB: 使えないため、表示できません$/]],
    ['estimate が失敗する', () => { StorageManager.prototype.estimate = () => Promise.reject(new TypeError('x')); }, [/^localStorage: 1 KB 未満/, /^IndexedDB: 取得できません$/]],
    ['navigator.storage がない', () => { Object.defineProperty(Navigator.prototype, 'storage', { get: () => undefined }); }, [/^localStorage: 1 KB 未満/, /^IndexedDB: 取得できません$/]],
    ['内訳がない', () => { StorageManager.prototype.estimate = async () => ({ usage: 3 * 1024 * 1024, quota: 1e9 }); }, [/^localStorage: 1 KB 未満/, /^IndexedDB: 約 3\.0 MB\(ブラウザによる、ほかの保存領域も含む概算。/]],
  ]) {
    const c = await context({}, init), p = await open(c); await add(p, 'A'); await settle(p);
    const got = await read(p);
    ok(`${name}: その旨を表示し、TODO を追加できる`, want.every((w, i) => w.test(got[i])) && got[2] === '' && await p.locator('#list > li').count() === 1, JSON.stringify(got));
    await c.close();
  }
  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) {
    const tag = `${width}px ${colorScheme}`, c = await context({ viewport: { width, height: 800 }, colorScheme }), p = await open(c);
    await fill(p, WARN + 1); await refresh(p);
    const m = await p.evaluate(() => {
      const lum = (s) => { const [r, g, b] = s.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const bg = lum(getComputedStyle(document.body).backgroundColor);
      const nodes = [...document.querySelectorAll('[aria-labelledby=usage-heading] > *')];
      return { min: Math.min(...nodes.map((e) => { const [a, b] = [lum(getComputedStyle(e).color), bg].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); })), inside: nodes.every((e) => e.scrollWidth <= e.clientWidth), wide: document.documentElement.scrollWidth, role: document.querySelector('#usage-warning').getAttribute('role') };
    });
    ok(`${tag} 横にはみ出さず、コントラスト比 4.5 以上`, m.min >= 4.5 && m.inside && m.wide <= width && m.role === 'status', JSON.stringify(m));
    await p.locator('[aria-labelledby=usage-heading]').scrollIntoViewIfNeeded();
    await p.screenshot({ path: process.env.USAGE_SHOTS ? `${process.env.USAGE_SHOTS}/usage-${width}-${colorScheme}.png` : shot(`usage-${width}-${colorScheme}.png`) });
    await c.close();
  }
  ok('コンソールとページのエラーなし', errors.length === 0, errors.join(' | '));
});
