// 新しい版の確認(#47)。本物の GitHub には通信せず、route で version.json の応答を差し替える
const fs = require('fs'), path = require('path');
const playwright = require('playwright');
const { FILE, HTTP, SOURCE, VERSION, UPDATE_URL, UPDATE_INFO, TMP, launch, dirUrl, tempDir, oldVersion, eq, ok, main, fillAdd, submitAdd } = require('../lib/support');

const CHANGELOG_URL = 'https://github.com/teqnika/localtaskmgr/blob/main/CHANGELOG.md';
const NEWER = VERSION.split('.').map((n, i) => (i === 2 ? Number(n) + 1 : n)).join('.');
const OLDER = '0.0.1';
const NOON = '2026-12-25T12:00:00+09:00';
const NEXT_DAY = '2026-12-26T09:00:00+09:00';

main(async () => {
  {
    const json = fs.readFileSync(path.join(__dirname, '..', '..', 'version.json'), 'utf8');
    eq('version.json は {"version": APP_VERSION} だけ', JSON.parse(json), { version: VERSION });
    const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(SOURCE)?.[1];
    eq('CSP は default-src none のまま、connect-src は UPDATE_URL だけ', csp, `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src ${UPDATE_URL}`);
    ok('UPDATE_URL と CHANGELOG_URL の定数がテストと同じ', SOURCE.includes(`const UPDATE_URL = '${UPDATE_URL}';`) && SOURCE.includes(`const CHANGELOG_URL = '${CHANGELOG_URL}';`));
  }

  const dir = tempDir('update');
  fs.copyFileSync(FILE, path.join(dir, 'new.html'));
  fs.writeFileSync(path.join(dir, 'blank.html'), '<!doctype html><title>blank</title>');
  for (const v of ['1.3.0', '1.4.0']) fs.copyFileSync(oldVersion(v), path.join(dir, `old-${v}.html`));   // 同じ保存先を共有する
  const base = await dirUrl(dir);
  const browser = await launch(undefined, { real: true });
  const errors = [];

  // reply: 応答を返す関数(route を受け取る)。c.asked に version.json への要求、c.others にそれ以外の外部への要求を記録する
  const prepare = async (c, name) => {
    c.setDefaultTimeout(8000); c.asked = []; c.others = []; c.net = []; c.reply = (r) => fulfill(r, VERSION);
    c.on('request', (r) => { const u = r.url(); if (u === UPDATE_URL) c.asked.push(r); else if (/^https?:/.test(u) && !u.startsWith(base) && u !== CHANGELOG_URL) c.others.push(u); });
    c.on('page', (p) => {
      p.on('pageerror', (e) => errors.push(`${name}: ${e}`)); p.on('dialog', (d) => d.accept());
      p.on('console', (m) => {
        if (!/error|warning/.test(m.type())) return;
        // 通信の失敗はブラウザ自身が記録する。アプリの出力ではないため、version.json の読み込み失敗だけは分けて数える
        if (m.location().url === UPDATE_URL && /^Failed to load resource/.test(m.text())) c.net.push(m.text()); else errors.push(`${name}: ${m.text()}`);
      });
    });
    await c.addInitScript(() => { window.csp = []; document.addEventListener('securitypolicyviolation', (e) => window.csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
    await c.route('**', (r) => {
      const u = r.request().url();
      if (u === UPDATE_URL) return c.reply(r);
      if (u === CHANGELOG_URL) return r.fulfill({ contentType: 'text/html', body: '<title>CHANGELOG</title>' });
      return u.startsWith(base) ? r.continue() : r.abort();
    });
    await c.clock.install({ time: new Date(NOON) });
    return c;
  };
  const fulfill = (r, version, extra = {}) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ version }), ...extra });
  const run = async (name, fn, o = {}) => {
    const c = await prepare(await browser.newContext({ viewport: { width: 1000, height: 700 }, ...o }), name);
    try { await fn(c); } catch (e) { ok(`${name}: 途中で止まらない`, false, String(e.stack).split('\n').slice(0, 3).join(' | ')); }
    eq(`${name}: 外部への通信は version.json だけ`, c.others, []);
    await c.close();
  };
  const open = async (c, n = 'new', init) => { const p = await c.newPage(); if (init) await p.addInitScript(init); await p.goto(`${base}${n}.html`); await p.waitForSelector('#main:not([hidden])'); await p.waitForTimeout(300); return p; };
  const reopen = async (p) => { await p.reload(); await p.waitForSelector('#main:not([hidden])'); await p.waitForTimeout(300); };
  const shut = async (p) => { const d = p.waitForEvent('close'); await p.close({ runBeforeUnload: true }); await d; };
  const notices = (p) => p.locator('#notices .notice p').allTextContents();
  const csp = (p) => p.evaluate(() => window.csp);
  // 初回の案内を出させて閉じ、確かめる状態にする
  const informed = async (c) => { const p = await open(c); await p.locator('#notices').getByText('閉じる').click(); await p.waitForTimeout(200); return p; };
  const newerText = `新しい版 ${NEWER} があります(今の版は ${VERSION})。変更点と更新の手順を確認してください。`;

  await run('初回と1日1回', async (c) => {
    await c.addCookies([{ name: 'k', value: 'v', domain: 'raw.githubusercontent.com', path: '/', secure: true, sameSite: 'None' }]);
    let p = await open(c);
    eq('初めて開いたときは案内だけを出し、通信しない', [await notices(p), c.asked.length, await p.isChecked('#update-check')], [[UPDATE_INFO], 0, true]);
    await reopen(p);
    const [req] = c.asked;
    eq('2回目に開いたときに1回だけ確かめ、案内は出さない', [c.asked.length, await notices(p)], [1, []]);
    const h = await req.allHeaders();
    eq('GET で、Cookie と Referer を送らない', [req.method(), 'cookie' in h, h.referer ?? ''], ['GET', false, '']);
    await reopen(p); await shut(p); p = await open(c); const q = await open(c);
    eq('同じ日は、再読み込み、開き直し、別のタブでも確かめない', c.asked.length, 1);
    await shut(q);
    await c.clock.setSystemTime(new Date(NEXT_DAY)); await reopen(p);
    eq('翌日はもう一度確かめる', c.asked.length, 2);
    eq('CSP 違反がない', await csp(p), []);
  });

  await run('新しい版の通知', async (c) => {
    c.reply = (r) => fulfill(r, NEWER);
    const p = await informed(c); await reopen(p);
    eq('新しい版なら、版番号を入れて知らせる', await notices(p), [newerText]);
    const [tab] = await Promise.all([c.waitForEvent('page'), p.locator('#notices').getByText('変更点を開く').click()]);
    await tab.waitForLoadState();
    eq('「変更点を開く」で CHANGELOG.md を新しいタブに開き、opener を渡さない', [tab.url(), await tab.evaluate(() => window.opener)], [CHANGELOG_URL, null]);
    await tab.close();
    await p.locator('#notices').getByText('閉じる').click(); await reopen(p);
    eq('閉じたら、同じ日は出さない', [await notices(p), c.asked.length], [[], 1]);
    await c.clock.setSystemTime(new Date(NEXT_DAY)); await reopen(p);
    eq('翌日の確認でまた知らせる', [await notices(p), c.asked.length], [[newerText], 2]);
    for (const [label, v] of [['同じ版', VERSION], ['古い版', OLDER]]) {
      c.reply = (r) => fulfill(r, v); await c.clock.setSystemTime(new Date(Date.parse(NEXT_DAY) + (label === '同じ版' ? 1 : 2) * 864e5)); await reopen(p);
      eq(`${label}なら何も出さない`, [await notices(p), c.asked.length], [[], label === '同じ版' ? 3 : 4]);
    }
    eq('CSP 違反がない', await csp(p), []);
  });

  // 失敗はすべて何も出さず、TODO の操作は普通に動く
  const bad = {
    404: (r) => r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: 'Not Found' }),
    500: (r) => r.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: '{"version":"9.9.9"}' }),
    '不正な JSON': (r) => fulfill(r, '', { body: '{"version":' }),
    'version がない': (r) => fulfill(r, '', { body: '{"v":"9.9.9"}' }),
    'version が数値': (r) => fulfill(r, '', { body: '{"version":9}' }),
    'null': (r) => fulfill(r, '', { body: 'null' }),
    '9.9': (r) => fulfill(r, '9.9'),
    '9.9.9-beta': (r) => fulfill(r, '9.9.9-beta'),
    '5桁': (r) => fulfill(r, '99999.0.0'),
    HTML: (r) => fulfill(r, '<img src=x onerror="window.__xss=1">9.9.9'),
    '1KB を超える': (r) => fulfill(r, '', { body: JSON.stringify({ version: '9.9.9' }).padEnd(1025, ' ') }),
    '通信の失敗': (r) => r.abort(),
  };
  for (const [label, reply] of Object.entries(bad)) {
    await run(`失敗: ${label}`, async (c) => {
      c.reply = reply;
      const p = await informed(c); await reopen(p); const shown = await notices(p);
      await fillAdd(p, '#add-title', '失敗後'); await submitAdd(p); await reopen(p);
      eq('何も表示せず、確認は1回、TODO は保存される', [shown, c.asked.length, await p.locator('#list .title').allTextContents(), await p.evaluate(() => window.__xss ?? null)], [[], 1, ['失敗後'], null]);
      eq('CSP 違反がない', await csp(p), []);
      if (c.net.length) console.log(`INFO ${label}: ブラウザが記録した通信の失敗: ${c.net.join(' | ')}`);
    });
  }
  await run('ちょうど 1KB の応答は読む', async (c) => {
    c.reply = (r) => fulfill(r, '', { body: JSON.stringify({ version: NEWER }).padEnd(1024, ' ') });
    const p = await informed(c); await reopen(p);
    eq('知らせる', await notices(p), [newerText]);
  });

  // 応答を止めておき、打ち切った後に新しい版を返しても知らせないこと
  const held = async (c) => { let release; const wait = new Promise((d) => { release = d; }); c.reply = async (r) => { await wait; await fulfill(r, NEWER).catch(() => {}); }; return () => release(); };
  await run('5秒で打ち切る', async (c) => {
    const go = await held(c); const p = await informed(c); await reopen(p);
    await c.clock.fastForward(5100); await p.waitForTimeout(100); go(); await p.waitForTimeout(500);
    eq('打ち切った応答は使わない', [await notices(p), c.asked.length], [[], 1]);
  });
  await run('4秒なら待つ', async (c) => {
    const go = await held(c); const p = await informed(c); await reopen(p);
    await c.clock.fastForward(4000); go(); await p.waitForTimeout(500);
    eq('知らせる', await notices(p), [newerText]);
  });
  await run('確認中にオフにする', async (c) => {
    const go = await held(c); const p = await informed(c); await reopen(p);
    await p.uncheck('#update-check'); go(); await p.waitForTimeout(500);
    eq('打ち切り、知らせない', [await notices(p), c.asked.length], [[], 1]);
  });
  if (HTTP) console.log('INFO http では、オフラインの確認を省く(ページ自体を読めないため)');
  else await run('オフライン', async (c) => {
    c.reply = (r) => fulfill(r, NEWER);
    const p = await informed(c); await c.setOffline(true); await reopen(p);
    eq('オフラインでは確かめず、何も出さない', [await notices(p), c.asked.length], [[], 0]);
    await c.setOffline(false); await reopen(p);
    eq('つながったら、その日のうちに確かめる', [await notices(p), c.asked.length], [[newerText], 1]);
  });

  await run('オフ', async (c) => {
    let p = await open(c);
    await p.locator('#notices').getByText('確認を止める').click(); await p.waitForTimeout(300);
    eq('「確認を止める」で案内を閉じ、チェックも外れる', [await notices(p), await p.isChecked('#update-check')], [[], false]);
    await reopen(p); await shut(p); p = await open(c);
    await shut(p); p = await open(c, 'new', () => { if (!sessionStorage.cleared) { sessionStorage.cleared = 1; localStorage.clear(); } });
    await c.clock.setSystemTime(new Date(NEXT_DAY)); await reopen(p);
    eq('再読み込み、開き直し、localStorage の消去、翌日でも確かめない', [c.asked.length, await p.isChecked('#update-check'), await notices(p)], [0, false, []]);
    await p.check('#update-check'); await reopen(p);
    eq('チェックを入れ直すと確かめる', [c.asked.length, await p.isChecked('#update-check')], [1, true]);
  });
  {
    const name = 'ブラウザの再起動';
    const profile = fs.mkdtempSync(path.join(TMP, 'profile-'));
    const start = async () => prepare(await playwright.chromium.launchPersistentContext(profile), name);
    let c = await start(); let p = await open(c); await p.uncheck('#update-check'); await p.waitForTimeout(300); await shut(p); await c.close();
    c = await start(); await c.clock.setSystemTime(new Date(NEXT_DAY)); p = await open(c);
    eq(`[${name}] 再起動してもオフのまま、確かめない`, [c.asked.length, await p.isChecked('#update-check'), await notices(p)], [0, false, []]);
    await c.close();
  }
  await run('別のタブとの同期', async (c) => {
    const a = await informed(c), b = await open(c);
    await a.uncheck('#update-check'); await b.waitForTimeout(500);
    eq('別のタブでオフにすると、このタブのチェックも外れる', await b.isChecked('#update-check'), false);
    await a.check('#update-check'); await b.waitForTimeout(500);
    eq('オンに戻すと、このタブも入る', await b.isChecked('#update-check'), true);
  });
  // セッションの復元などで、複数のタブが同時に開く場合。別のページで同じロックを持っておき、両方のタブを確認の直前で待たせてから放す
  const both = async (c, init, hold = !init) => {
    const holder = hold ? await c.newPage() : null;
    if (holder) { await holder.goto(`${base}blank.html`); await holder.evaluate(() => new Promise((held) => navigator.locks.request('local-todo:update', () => { held(); return new Promise((r) => { window.release = r; }); }))); }
    const tabs = await Promise.all([open(c, 'new', init), open(c, 'new', init)]);
    if (holder) { await holder.evaluate(() => window.release()); await tabs[0].waitForTimeout(500); await holder.close(); }
    return [tabs, (await Promise.all(tabs.map(notices))).flat()];
  };
  for (const [label, init] of [['同時に開いた2つのタブ', undefined], ['Locks API が使えないとき', () => { Object.defineProperty(Navigator.prototype, 'locks', { get: () => undefined }); }]]) {
    await run(label, async (c) => {
      c.reply = (r) => fulfill(r, NEWER);
      let [tabs, texts] = await both(c, init);
      const first = c.asked.length;
      if (!init) eq('初回の案内は1回だけ出し、通信しない', [texts, first], [[UPDATE_INFO], 0]);
      else ok('初回の案内が出て、止まらない', texts.includes(UPDATE_INFO), JSON.stringify(texts));   // ロックがないと、重なることはある
      for (const p of tabs) await shut(p);
      await c.clock.setSystemTime(new Date(NEXT_DAY));
      [tabs, texts] = await both(c, init);
      if (!init) eq('次に同時に開いても、確かめるのは1回で、通知も1回', [c.asked.length, texts], [1, [newerText]]);
      else ok('確かめて知らせ、止まらない', c.asked.length > first && texts.includes(newerText), JSON.stringify([c.asked.length, texts]));
    });
  }
  // 保存先の故障。noLocal は、ほかのタブからの知らせも届かない (#48、#49)
  const noLocal = () => {
    Storage.prototype.getItem = () => { throw new Error('x'); }; Storage.prototype.setItem = () => { throw new Error('x'); };
    window.BroadcastChannel = class { addEventListener() {} postMessage() {} };
  };
  const noDb = () => { IDBFactory.prototype.open = () => { throw new Error('x'); }; };
  const neither = () => { Storage.prototype.getItem = () => { throw new Error('x'); }; Storage.prototype.setItem = () => { throw new Error('x'); }; IDBFactory.prototype.open = () => { throw new Error('x'); }; };
  const stuck = () => { Storage.prototype.getItem = () => { throw new Error('x'); }; Storage.prototype.setItem = () => { throw new Error('x'); }; IDBFactory.prototype.open = () => ({}); };   // 開く要求が終わらない
  const readOnly = () => { Storage.prototype.setItem = () => { throw new Error('x'); }; IDBObjectStore.prototype.put = () => { throw new Error('x'); }; };
  await run('IndexedDB だけのとき、同時に開いた2つのタブ', async (c) => {
    c.reply = (r) => fulfill(r, NEWER);
    let [tabs, texts] = await both(c, noLocal, true);
    eq('初回の案内は合計1回で、通信しない', [texts, c.asked.length], [[UPDATE_INFO], 0]);
    for (const p of tabs) await shut(p);
    await c.clock.setSystemTime(new Date(NEXT_DAY));
    [tabs, texts] = await both(c, noLocal, true);
    eq('翌日の通信と通知も合計1回', [c.asked.length, texts], [1, [newerText]]);
  });
  for (const [label, init] of [['IndexedDB だけ使える', noLocal], ['localStorage だけ使える', noDb]]) {
    await run(label, async (c) => {
      const p = await open(c, 'new', init); const first = [await notices(p), c.asked.length];
      await reopen(p); await reopen(p); const same = [await notices(p), c.asked.length];
      await c.clock.setSystemTime(new Date(NEXT_DAY)); await reopen(p);
      eq('初回の案内と、1日1回の確認が動く', [first, same, c.asked.length], [[[UPDATE_INFO], 0], [[], 1], 2]);
    });
  }
  for (const [label, init] of [['保存先が両方使えない', neither], ['localStorage が使えず、IndexedDB の応答もない', stuck]]) {
    await run(label, async (c) => {
      const p = await open(c, 'new', init); const seen = [(await notices(p)).includes(UPDATE_INFO)];
      await fillAdd(p, '#add-title', '保存できない'); await submitAdd(p); const titles = await p.locator('#list .title').allTextContents();
      await reopen(p); seen.push((await notices(p)).includes(UPDATE_INFO));
      await c.clock.setSystemTime(new Date(NEXT_DAY)); await reopen(p); seen.push((await notices(p)).includes(UPDATE_INFO));
      eq('起動は止まらず、何度開いても案内も通信もしない', [titles, seen, c.asked.length], [['保存できない'], [false, false, false], 0]);
    });
  }
  await run('案内の後に、両方に書き込めなくなった', async (c) => {
    c.reply = (r) => fulfill(r, NEWER);
    let p = await informed(c); await shut(p);
    p = await open(c, 'new', readOnly); await reopen(p);
    eq('同じ日に2回開いても通信せず、通知もしない', [c.asked.length, (await notices(p)).includes(newerText)], [0, false]);
    await shut(p); p = await open(c);
    eq('書き込めるようになれば、次に開いたときに確かめる', [c.asked.length, await notices(p)], [1, [newerText]]);
  });
  await run('旧版のタブとの同時使用', async (c) => {
    const p = await informed(c); await p.uncheck('#update-check'); await p.waitForTimeout(300);
    const old = await open(c, 'old-1.4.0'); await fillAdd(old, '#add-title', '旧版で追加'); await submitAdd(old); await old.waitForTimeout(400); await shut(old);
    await c.clock.setSystemTime(new Date(NEXT_DAY)); await reopen(p);
    eq('旧版のタブが保存しても、オフの設定が残り、確かめない', [await p.isChecked('#update-check'), c.asked.length, await p.locator('#list .title').allTextContents()], [false, 0, ['旧版で追加']]);
    await p.check('#update-check'); await reopen(p);
    const again = await open(c, 'old-1.4.0'); await fillAdd(again, '#add-title', '旧版でもう1件'); await submitAdd(again); await again.waitForTimeout(400); await shut(again);
    await reopen(p);
    eq('確認した日の記録も残り、同じ日は重ねて確かめない', [c.asked.length, await p.isChecked('#update-check')], [1, true]);
  });
  await run('JSON と更新時の書き出し', async (c) => {
    const old = await open(c, 'old-1.3.0'); await fillAdd(old, '#add-title', '更新前'); await submitAdd(old); await old.waitForTimeout(400); await shut(old);
    const [download, p] = await Promise.all([c.waitForEvent('download', { timeout: 15000 }), open(c)]);
    const texts = await notices(p);
    ok('旧版からの更新では、自動書き出しと更新の通知に加えて、初回の案内が出る', !!download && texts.length === 2 && texts.some((t) => t.includes('更新しました')) && texts.includes(UPDATE_INFO), JSON.stringify(texts));
    await p.uncheck('#update-check'); await p.waitForTimeout(300);
    const [file] = await Promise.all([p.waitForEvent('download'), p.click('#export')]);
    const json = fs.readFileSync(await file.path(), 'utf8');
    eq('書き出した JSON に版の確認の記録が入らない', [/update:|update-check/.test(json), JSON.parse(json).todos.map((t) => t.title)], [false, ['更新前']]);
  });

  // 見た目とキーボード
  for (const width of [360, 1000]) for (const colorScheme of ['light', 'dark']) {
    await run(`${width}px ${colorScheme}`, async (c) => {
      c.reply = (r) => fulfill(r, NEWER);
      const p = await open(c);
      const measure = () => p.evaluate(() => {
        const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const ratio = (fg, bg) => { const [a, b] = [fg, bg].map(lum).sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
        const bodyBg = getComputedStyle(document.body).backgroundColor;
        const n = document.querySelector('#notices .notice');
        const pairs = [[document.querySelector('#notices .notice p'), getComputedStyle(n).backgroundColor],
          [document.querySelector('#update-check').closest('label'), bodyBg], [document.querySelector('#update-heading + label + p'), bodyBg], [document.querySelector('footer a'), bodyBg]];
        const min = Math.min(...pairs.map(([e, bg]) => ratio(getComputedStyle(e).color, bg)));
        const out = [...document.querySelectorAll('#notices .notice, .backup, footer')].some((e) => e.getBoundingClientRect().right > innerWidth + 0.5);
        return { min: Math.round(min * 100) / 100, wide: document.documentElement.scrollWidth - innerWidth, out };
      });
      for (const [label, ready] of [['初回の案内', async () => {}], ['新しい版の通知', async () => { await p.locator('#notices').getByText('閉じる').click(); await reopen(p); }]]) {
        await ready();
        const m = await measure();
        ok(`${label}: 横にはみ出さず、コントラスト比 4.5 以上`, m.wide <= 0 && !m.out && m.min >= 4.5, JSON.stringify(m));
      }
      if (width === 360 && colorScheme === 'light') {
        // 設定のチェックボックスは「JSON を読み込む」の次、通知のボタンはフッタのリンクの後に Tab で移れる
        await p.focus('#import'); await p.keyboard.press('Tab');
        const ring = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
        eq('Tab でチェックボックスに移れ、フォーカス表示がある', [await p.evaluate(() => document.activeElement.id), ring !== 'none'], ['update-check', true]);
        await p.keyboard.press('Space'); await p.waitForTimeout(200);
        eq('Space で切り替えられる', await p.isChecked('#update-check'), false);
        await p.keyboard.press('Space'); await p.waitForTimeout(200);
        await p.focus('footer a:last-of-type'); await p.keyboard.press('Tab');
        eq('Tab で通知のボタンに移れる', await p.evaluate(() => document.activeElement.textContent), '変更点を開く');
        const [tab] = await Promise.all([c.waitForEvent('page'), p.keyboard.press('Enter')]); await tab.waitForLoadState();
        eq('Enter で CHANGELOG.md を開く', tab.url(), CHANGELOG_URL); await tab.close();
      }
      eq('CSP 違反がない', await csp(p), []);
    }, { viewport: { width, height: 700 }, colorScheme });
  }
  await run('初回の案内のキーボード操作', async (c) => {
    const p = await open(c);
    await p.focus('footer a:last-of-type'); await p.keyboard.press('Tab');
    eq('Tab で「確認を止める」に移れる', await p.evaluate(() => document.activeElement.textContent), '確認を止める');
    await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    eq('Enter でオフになり、案内を閉じ、フォーカスは一覧の見出しへ', [await p.isChecked('#update-check'), await notices(p), await p.evaluate(() => document.activeElement.id)], [false, [], 'list-heading']);
  });

  ok('コンソールエラー/警告とページのエラーがない(version.json の読み込み失敗のブラウザの記録を除く)', errors.length === 0, errors.join('\n'));
});
