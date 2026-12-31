// Cloudflare Workers 版(サインインの必須、端末間の同期、同時の変更と削除、つながらない間、人ごとの分離、下書きと設定を送らないこと、同期を止める場合、大きなデータ、360px と 1000px・ライト/ダーク)。
// クッキー test-user で、Cloudflare Access のサインインを再現する。端末はブラウザのコンテキストで分ける
const { launch, ok, eq, main, tempDir, shot, fillAdd, submitAdd, openEdit } = require('../lib/support');
const { startWorker } = require('../lib/worker-server');
const buildPage = require('../../worker/build');

const LONG = 25000;               // 15秒ごとの確認を待つ上限

main(async () => {
  const server = await startWorker(tempDir('worker'));
  const { url } = server;
  try {
    const browser = await launch();
    const problems = [], external = [];
    const device = async (user, o = {}) => {
      const c = await browser.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo', ...o });
      c.setDefaultTimeout(10000);
      if (user) await c.addCookies([{ name: 'test-user', value: encodeURIComponent(user), url }]);
      c.on('request', (r) => { if (!r.url().startsWith(url) && !r.url().startsWith('blob:')) external.push(r.url()); });
      c.on('page', (p) => {
        p.on('pageerror', (e) => problems.push(String(e)));
        // 通信の失敗は、確認のためにわざと起こす
        p.on('console', (m) => { if (/error|warning/.test(m.type()) && !m.text().startsWith('Failed to load resource')) problems.push(m.text()); });
      });
      return c;
    };
    const status = (p, text, timeout = LONG) => p.waitForFunction((t) => document.querySelector('#sync-status').textContent.includes(t), text, { timeout });
    const saved = (p) => status(p, '保存済み');
    const open = async (c, wait = true) => { const p = await c.newPage(); await p.goto(url); await p.waitForSelector('#main:not([hidden])'); if (wait) await saved(p); return p; };
    const add = async (p, title) => { await fillAdd(p, '#add-title', title); await submitAdd(p); };
    // 送り終わるまで待つ
    const addSynced = async (p, title) => { const sent = p.waitForResponse((r) => r.request().method() === 'PUT' && r.ok()); await add(p, title); await sent; await saved(p); };
    const titles = async (p) => (await p.locator('#list .title').allTextContents()).sort();
    const shows = (p, want) => p.waitForFunction((w) => JSON.stringify([...document.querySelectorAll('#list .title')].map((e) => e.textContent).sort()) === w, JSON.stringify([...want].sort()), { timeout: LONG }).then(() => true, () => false);
    const row = (p, title) => p.locator('#list > li').filter({ has: p.locator('.title', { hasText: new RegExp(`^${title}$`) }) });
    const rename = async (p, from, to) => { const id = await row(p, from).getAttribute('data-id'); const li = p.locator(`#list > li[data-id="${id}"]`); await openEdit(li.locator('button', { hasText: /^編集$/ })); await li.locator('form input[type=text]').first().fill(to); await li.locator('form button', { hasText: /^保存$/ }).click(); };
    const remove = (p, title) => row(p, title).locator('button[title="削除"]').click();
    // 今すぐ確かめさせる
    const poke = (p) => p.evaluate(() => { window.dispatchEvent(new Event('online')); });
    const page = buildPage();
    const api = (user, { method = 'GET', query = '', body, as = user, build = page.build, headers = {} } = {}) => fetch(`${url}api/doc${query}`, {
      method, body, headers: { ...(user && { cookie: `test-user=${encodeURIComponent(user)}` }), 'T4sk-Auth-User': encodeURIComponent(as ?? ''), 'T4sk-Build': build, ...headers },
    });
    const answer = async (r) => [r.status, (await r.json()).code];

    // サインインと入口
    {
      const r = await fetch(url);
      ok('サインインしていなければ、画面を出さずに断る', r.status === 403 && !(await r.text()).includes('<script'));
      eq('サインインしていなければ、データも読めない', await answer(await api(null)), [403, 'signin']);
      eq('人を特定できないサインインも断る', await answer(await api('')), [403, 'signin']);
      eq('ほかのパスは 404', await answer(await fetch(`${url}nothing`, { headers: { cookie: 'test-user=a%40example.com' } })), [404, 'not_found']);
      const signed = await fetch(url, { headers: { cookie: `test-user=${encodeURIComponent('A"><b>@Example.com')}` } });
      ok('メールアドレスは小文字にそろえ、HTML として解釈させない', (await signed.text()).includes('<meta name="t4sk-user" content="a&#34;&#62;&#60;b&#62;@example.com">'));
      const csp = signed.headers.get('content-security-policy');
      ok('CSP は自分のサーバーとの通信だけを許し、unsafe-inline の script を許さない', csp.includes("connect-src 'self';") && /script-src 'sha256-[^']+';/.test(csp), csp);
      ok('ほかのサイトの枠に入れられず、キャッシュもさせない', csp.includes("frame-ancestors 'none'") && signed.headers.get('cache-control').includes('no-store'));
    }

    // 書き込みの条件
    {
      const user = 'api@example.com', body = JSON.stringify({ version: 1, clock: 1, todos: [], categories: [] });
      const put = (query, o) => api(user, { method: 'PUT', query, body, ...o });
      const first = await api(user);
      eq('最初は空', [first.status, first.headers.get('t4sk-rev'), await first.text()], [200, '', '']);
      const one = await put('?base='), rev = one.headers.get('t4sk-rev');
      ok('空のときに書き込める', one.status === 200 && rev.length > 10);
      eq('読んだ後に変わっていれば断る', await answer(await put('?base=')), [409, 'conflict']);
      eq('変わっていなければ、中身を送らない', (await api(user, { query: `?rev=${rev}` })).status, 204);
      eq('形の違うデータは断る', await answer(await put(`?base=${rev}`, { body: '{"version":1}' })), [400, 'invalid']);
      eq('大きすぎるデータは断る', await answer(await put(`?base=${rev}`, { body: 'x'.repeat(16 * 2 ** 20 + 1) })), [413, 'too_large']);
      eq('別の人の画面からは書き込めない', await answer(await put(`?base=${rev}`, { as: 'b@example.com' })), [409, 'user_changed']);
      eq('古い画面からは書き込めない', await answer(await put(`?base=${rev}`, { build: 'old' })), [409, 'updated']);
      eq('断った後も元の内容が残る', await (await api(user)).text(), body);
    }

    // 2台の端末
    const A = await device('a@example.com'), B = await device('a@example.com');
    const a = await open(A), b = await open(B);
    {
      ok('サインインした人を表示する', (await a.textContent('#sync-user')).includes('a@example.com'));
      await addSynced(a, '買い物');
      ok('別の端末の変更が、操作しなくても表示される', await shows(b, ['買い物']), await titles(b));
      // B が知らない間に A と B の両方で変える
      await addSynced(a, '掃除');
      await addSynced(b, '洗濯');
      await poke(a);
      ok('両方の端末で同時に追加しても、どちらも残る', await shows(a, ['買い物', '掃除', '洗濯']) && await shows(b, ['買い物', '掃除', '洗濯']), [await titles(a), await titles(b)]);
      await row(b, '洗濯').locator('button.status').click(); await b.waitForResponse((r) => r.request().method() === 'PUT' && r.ok());
      await poke(a);
      ok('In-Progress も伝わる', await a.waitForFunction(() => document.querySelectorAll('#list button.status[data-status=inprogress]').length === 1).then(() => true, () => false));
      const sent = b.waitForResponse((r) => r.request().method() === 'PUT' && r.ok()); await remove(b, '掃除'); await sent;
      await poke(a);
      ok('削除も伝わり、復活しない', await shows(a, ['買い物', '洗濯']), await titles(a));
      await a.reload(); await saved(a);
      eq('再読み込みしても同じ', await titles(a), ['洗濯', '買い物'].sort());
      // 変更がなければ書き込まない
      let puts = 0; const count = (r) => { if (r.method() === 'PUT') puts++; }; a.on('request', count); b.on('request', count);
      for (let i = 0; i < 3; i++) { await poke(a); await poke(b); await a.waitForTimeout(200); }
      eq('変更がなければ、書き込みを繰り返さない', puts, 0);
      a.off('request', count); b.off('request', count);
    }

    // つながらない間
    {
      await A.setOffline(true);
      await add(a, 'オフラインで追加');
      await status(a, 'つながらない');
      ok('つながらないことを画面下でも知らせる', await a.waitForFunction(() => document.querySelector('#notices').textContent.includes('サーバーにつながらない')).then(() => true, () => false));
      // B の削除より更新番号が確実に大きくなるよう、続けて変える
      for (const [from, to] of [['買い物', '買い物x'], ['買い物x', '買い物y'], ['買い物y', '買い物z'], ['買い物z', '買い物2']]) await rename(a, from, to);
      const sent = b.waitForResponse((r) => r.request().method() === 'PUT' && r.ok()); await remove(b, '買い物'); await sent;
      await rename(b, '洗濯', '洗濯2'); await b.waitForTimeout(1000); await saved(b);
      await A.setOffline(false);
      await saved(a); await poke(b);
      const want = ['オフラインで追加', '洗濯2', '買い物2'];
      ok('つながると自動で送り、別の端末の削除より後の変更も残して、両方の端末が同じ内容になる', await shows(a, want) && await shows(b, want), [await titles(a), await titles(b)]);
      ok('通知は自動で消える', await a.waitForFunction(() => !document.querySelector('#notices').textContent).then(() => true, () => false));
    }

    // 下書きと設定は送らない
    {
      await fillAdd(a, '#add-title', '書きかけの秘密'); await a.click('input[name=filter][value=done]', { force: true }); await a.waitForTimeout(1200);
      const text = await (await api('a@example.com')).text();
      ok('下書きと設定をサーバーに送らない', text.includes('洗濯2') && !text.includes('書きかけの秘密') && !/"(settings|draft|app|update):/.test(text));
      await a.reload(); await saved(a);
      eq('下書きはこの端末に残る', await a.inputValue('#add-title'), '書きかけの秘密');
      await a.click('input[name=filter][value=all]', { force: true });
    }

    // 閉じる直前の変更
    {
      await add(b, '閉じる直前'); await b.close({ runBeforeUnload: true });
      ok('変更してすぐ閉じても、別の端末に届く', await a.waitForTimeout(500).then(() => poke(a)) || await a.waitForFunction(() => document.querySelector('#list').textContent.includes('閉じる直前'), null, { timeout: LONG }).then(() => true, () => false));
    }

    // 人ごとの分離。同じブラウザで別の人がサインインし直す
    {
      await A.addCookies([{ name: 'test-user', value: encodeURIComponent('c@example.com'), url }]);
      await poke(a); await status(a, '別の人');
      await add(a, 'Aの後の変更'); await a.waitForTimeout(1200);
      eq('別の人に変わったら、その人のデータに書き込まない', await (await api('c@example.com')).text(), '');
      await a.locator('#notices button', { hasText: '再読み込み' }).click(); await a.waitForFunction(() => document.querySelector('#sync-user')?.textContent.includes('c@example.com')); await saved(a);
      eq('別の人の画面に、前の人の TODO が出ない', await titles(a), []);
      eq('別の人のサーバーにも混ざらない', await (await api('c@example.com')).text().then((t) => t.includes('洗濯')), false);
      await A.addCookies([{ name: 'test-user', value: encodeURIComponent('a@example.com'), url }]);
      await a.reload(); await saved(a);
      ok('元の人に戻ると、止めた間の変更も送る', (await titles(a)).includes('Aの後の変更') && (await (await api('a@example.com')).text()).includes('Aの後の変更'));
    }

    // 同期を止める場合と、サインインの期限切れ
    {
      const c = await device('d@example.com'), p = await open(c);
      await addSynced(p, '元のデータ');
      await c.route('**/api/doc*', (r) => r.fulfill({ status: 302, headers: { location: 'https://login.example/' } }));
      await add(p, '期限切れの間'); await status(p, '期限が切れた');
      ok('サインインの期限切れを知らせ、再読み込みを勧める', await p.locator('#notices button', { hasText: '再読み込み' }).count() === 1);
      await c.unroute('**/api/doc*'); await poke(p); await saved(p);
      ok('サインインし直すと、再読み込みしなくても送る', (await (await api('d@example.com')).text()).includes('期限切れの間'));
      const broken = JSON.stringify({ version: 1, clock: 99, categories: [], todos: [{ id: 'x' }] });
      const { headers } = await api('d@example.com');
      await api('d@example.com', { method: 'PUT', query: `?base=${headers.get('t4sk-rev')}`, body: broken });
      await poke(p); await status(p, '読み取れない'); await add(p, '読めない間'); await p.waitForTimeout(1200);
      ok('サーバーのデータを読めなければ、上書きせず、手元の TODO も消さない', await (await api('d@example.com')).text() === broken && (await titles(p)).length === 3);
      await c.route(url, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replace(/(name="t4sk-build" content=")[^"]+/, '$1old') }); });
      await p.reload(); await status(p, '更新された');
      ok('古い画面のままなら、同期を止めて再読み込みを勧める', await p.locator('#notices button', { hasText: '再読み込み' }).count() === 1);
      await c.close();
    }

    // 大きなデータ。SQLite の1行に収まらず、分けて保存する
    {
      const c = await device('big@example.com'), p = await open(c);
      const todos = Array.from({ length: 1500 }, (_, i) => ({ id: `t${i}`, title: `大きなデータ${i}`, due: '', priority: 'mid', memo: 'あ'.repeat(700), done: false, createdAt: i }));
      const sent = p.waitForResponse((r) => r.request().method() === 'PUT' && r.ok(), { timeout: 60000 });
      await p.setInputFiles('#import-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, todos })) });
      await sent; const bytes = Buffer.byteLength(await (await api('big@example.com')).text());
      ok('1MB を超えるデータを保存できる', bytes > 3e6, String(bytes));
      const other = await device('big@example.com'), q = await open(other);
      await q.waitForFunction(() => document.querySelectorAll('#list > li').length === 1500, null, { timeout: 60000 });
      eq('別の端末でも全件を同じ順に読める', await q.locator('#list .title').allTextContents(), await p.locator('#list .title').allTextContents());
      await c.close(); await other.close();
    }

    // 表示
    for (const [width, colorScheme] of [[360, 'light'], [1000, 'dark']]) {
      const c = await device(`${'long.'.repeat(12)}@example.com`, { viewport: { width, height: 700 }, colorScheme }), p = await open(c);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth);
      ok(`${width}px ${colorScheme} で横にはみ出さない`, wide <= width, String(wide));
      ok(`${width}px ${colorScheme} で、新しい版の確認と「このブラウザ内にだけ」の文が出ない`, !/GitHub から|ブラウザ内にだけ/.test(await p.textContent('#main')));
      await p.locator('#sync-status').scrollIntoViewIfNeeded(); await p.screenshot({ path: shot(`workers-${width}.png`) });
      await c.close();
    }
    eq('外部と通信しない', external, []);
    eq('コンソールエラーと CSP 違反がない', problems, []);
  } finally {
    await server.stop();
  }
});
