// 画面と「JSON を書き出す」の内容で結果を確かめる確認(storage-and-categories、features-and-old-tabs、save-failure、update-from-old など)の共通操作
const fs = require('fs'), path = require('path');
const { FILE, HTTP, TMP, launch, serve, fileUrl, tempDir, eq: compare, openAdd, closeAdd, inAdd, fillAdd, submitAdd, openEdit } = require('./support');
const ONLY = process.env.ONLY;    // 名前にこの文字を含む節だけを実行する
const mk = (id, o = {}) => ({ id, title: 'T-' + id, due: '', priority: 'mid', memo: '', done: false, createdAt: 1000, status: o.done === true ? 'close' : 'open', categories: [], ...o });
const old = (id, o = {}) => { const { categories, status, ...t } = mk(id, o); return t; };
const pack = (todos, categories) => JSON.stringify({ version: 1, ...(categories && { categories }), todos });
const byId = (l) => [...l].sort((a, b) => (a.id < b.id ? -1 : 1));

async function start() {
  let section = '', ran = 0;
  const eq = (name, got, want) => compare(`[${section}] ${name}`, got, want);
  const BARE = path.join(TMP, 'bare.html'); fs.writeFileSync(BARE, '<!DOCTYPE html><title>bare</title>');
  // 同じ場所のファイルを差し替えて、更新を再現する
  const WORK = path.join(tempDir('work'), 'todo.html');
  const install = (f) => fs.copyFileSync(f, WORK);
  install(FILE);
  let APP = fileUrl(WORK), BLANK = fileUrl(BARE);
  if (HTTP) {
    APP = await serve((url) => (url === '/' ? fs.readFileSync(WORK) : url === '/bare' ? '<!DOCTYPE html>' : undefined)); BLANK = APP + 'bare';
  }
  console.log('対象', APP);
  const browser = await launch();
  const problems = [], external = [], dialogs = [];
  const watch = (c) => {
    c.setDefaultTimeout(8000);
    c.on('request', (r) => { if (!r.url().startsWith('blob:') && r.url() !== APP && r.url() !== BLANK && !r.url().endsWith('favicon.ico')) external.push(r.url()); });
    c.on('page', (p) => {
      p.on('console', (m) => { if (/error|warning/.test(m.type())) problems.push(`[${section}] ${m.text()}`); });
      p.on('pageerror', (e) => problems.push(`[${section}] ${e}`));
      p.on('dialog', async (d) => { dialogs.push(d.type()); await d.accept().catch(() => {}); });
    });
    return c;
  };
  const context = async (o = {}) => watch(await browser.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo', ...o }));
  const ready = (p) => p.waitForSelector('#main:not([hidden])', { timeout: 60000 });
  // ls を渡すと、アプリの起動前に localStorage をその内容だけにする
  const open = async (c, { ls, init, arg, time } = {}) => {
    const p = await c.newPage();
    if (time) await p.clock.install({ time });
    if (ls) await p.addInitScript((e) => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; localStorage.clear(); for (const [k, v] of Object.entries(e)) localStorage.setItem(k, v); } }, ls);
    if (init) await p.addInitScript(init, arg);
    await p.goto(APP); await ready(p); return p;
  };
  const reload = async (p) => { await p.reload(); await ready(p); };
  const shut = async (p) => { const d = p.waitForEvent('close'); await p.close({ runBeforeUnload: true }); await d; };
  const settle = (p) => p.waitForTimeout(250);
  // IndexedDB を直接操作する。entries=null で DB ごと削除
  const idb = async (c, entries) => {
    const p = await c.newPage(); await p.goto(BLANK);
    const r = await p.evaluate(async (en) => {
      const req = (q) => new Promise((d, f) => { q.onsuccess = () => d(q.result); q.onerror = () => f(q.error); q.onblocked = () => f(new Error('blocked')); });
      if (en === null) { for (const name of ['local-todo', 'local-todo-tabs']) await req(indexedDB.deleteDatabase(name)); return null; }
      const o = indexedDB.open('local-todo', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); const db = await req(o);
      const st = db.transaction('kv', 'readwrite').objectStore('kv');
      for (const [k, v] of Object.entries(en)) await req(st.put(v, k));
      const ks = await req(st.getAllKeys()), vs = await req(st.getAll()); db.close(); return Object.fromEntries(ks.map((k, i) => [k, vs[i]]));
    }, entries);
    await p.close(); return r;
  };
  const dump = async (p) => {
    // 1ページ10回を超える連続ダウンロードは Chromium が止めるため、書き出される Blob を直接受け取る
    const text = await p.evaluate(async () => {
      const make = URL.createObjectURL, click = HTMLAnchorElement.prototype.click; let blob;
      URL.createObjectURL = (b) => { blob = b; return make.call(URL, b); }; HTMLAnchorElement.prototype.click = () => {};
      try { document.querySelector('#export').click(); } finally { URL.createObjectURL = make; HTMLAnchorElement.prototype.click = click; }
      return blob.text();
    });
    const v = JSON.parse(text);
    // 状態のない 1.1.0 以前の書き出しは、比べやすいよう done から補う
    const isNew = await p.evaluate(() => document.querySelector('input[name=filter][value=status-open]') !== null);
    if (!isNew) v.todos = v.todos.map(({ categories, ...t }) => ({ ...t, status: t.done ? 'close' : 'open', categories }));
    // 更新番号付きの書き出し(1.3.0 より後)は、更新番号などを除き、比べる項目だけをこの順に取り出す
    const only = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
    const todos = v.todos.map((t) => only(t, ['id', 'title', 'due', 'priority', 'memo', 'done', 'createdAt', 'status', 'categories']));
    const categories = v.categories?.map((c) => only(c, ['id', 'name', 'color']));
    return { text, todos: byId(todos), categories };
  };
  const titles = async (p) => (await p.locator('#list .title').allTextContents()).sort();
  const row = (p, t) => p.locator('#list > li').filter({ has: p.locator('.title', { hasText: new RegExp(`^${t}$`) }) });
  // 完了の切り替え。1.1.0 以前はチェックボックス、1.2.0 からは状態ボタン(未完了は close まで進め、close は左クリックで open にする)
  const setDone = async (li, on) => {
    const old = li.locator('.view > input');
    if (await old.count()) return old.setChecked(on);
    const b = li.locator('.view > button.status'); const now = await b.getAttribute('data-status');
    if ((now === 'close') !== on) await b.click({ button: now === 'open' ? 'right' : 'left' });
    if (await li.count() && (await b.getAttribute('data-status') === 'close') !== on) throw new Error('状態が変わらない');
  };
  // 1.3.0 から、削除ボタンは文字のないアイコンで、title が「削除」。旧版は文字で探す
  const btn = (l, n) => l.locator('button', { hasText: new RegExp(`^${n}$`) }).or(l.locator(`button[title="${n}"]`));
  const add = (p, t, cats = []) => inAdd(p, async () => { await p.fill('#add-title', t); for (const c of cats) await p.locator('#add-categories label.option', { hasText: new RegExp(`^${c}$`) }).locator('input').check(); await p.click('#add-form button[type=submit]'); });
  const edit = async (p, t, fn) => { const id = await row(p, t).getAttribute('data-id'); const li = p.locator(`#list > li[data-id="${id}"]`); await openEdit(btn(li, '編集')); const f = li.locator('form'); await fn(f); await btn(f, '保存').click(); };
  const pick = (f, c, on) => f.locator('label.option', { hasText: new RegExp(`^${c}$`) }).locator('input').setChecked(on);
  const manage = async (p) => { if (!await p.locator('#categories').evaluate((d) => d.open)) await p.click('#categories-summary'); };
  const cat = (p, n) => p.locator('#category-list > li').filter({ has: p.locator('.tag', { hasText: new RegExp(`^${n}$`) }) });
  const addCat = async (p, n) => { await manage(p); await p.fill('#category-name', n); await p.click('#category-form button'); };
  const editCat = async (p, n, { name, color }) => {
    await manage(p); await openEdit(btn(cat(p, n), '編集')); const f = p.locator('#category-list form');
    if (name !== undefined) await f.locator('input[type=text]').fill(name); if (color) await f.locator(`input[value=${color}]`).check(); await btn(f, '保存').click();
  };
  const delCat = async (p, n) => { await manage(p); await btn(cat(p, n), '削除').click(); };
  const catState = (d) => d.categories.map((c) => `${c.name}:${c.color}`);
  const tagsOf = (d) => Object.fromEntries(d.todos.map((t) => [t.title, t.categories.map((i) => d.categories.find((c) => c.id === i)?.name)]));
  const importText = async (p, text) => {
    await p.setInputFiles('#import-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await p.waitForFunction(() => /読み込め/.test(document.querySelector('#notices').textContent) || /読み込みました/.test(document.querySelector('#message').textContent));
  };
  const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const notice = (p) => p.textContent('#notices');
  // 保存先の故障。which: ls / db。window.__down で切り替える
  const breaker = (down) => {
    window.__down = down;
    const s = Storage.prototype.setItem; Storage.prototype.setItem = function (...a) { if (window.__down.includes('ls')) throw new DOMException('q', 'QuotaExceededError'); return s.apply(this, a); };
    const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...a) { if (window.__down.includes('db')) throw new Error('db'); return o.apply(this, a); };
    const t = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function (...a) { if (window.__down.includes('db')) throw new Error('db'); return t.apply(this, a); };
  };
  // 他のタブからの通知が届かないタブ。noLs なら localStorage 経由の取り込みも起きない
  const deaf = (noLs) => {
    window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true); window.BroadcastChannel = class { addEventListener() {} postMessage() {} };
    if (noLs) { Storage.prototype.getItem = () => { throw new Error('x'); }; Storage.prototype.setItem = () => { throw new Error('x'); }; }
  };
  // 最初の読み込みだけ、IndexedDB が ms 後に開くようにする。file:// では再読み込みで sessionStorage が空になることがあるため、印は window.name に置く
  const slowDb = (ms) => {
    if (location.protocol === 'about:' || window.name.includes('slowDb')) return; window.name += 'slowDb ';
    const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...a) {
      const q = {}; setTimeout(() => { const r = o.apply(this, a); for (const n of ['onupgradeneeded', 'onsuccess', 'onerror']) r[n] = (e) => { try { q.result = r.result; } catch { /* 開けなかった */ } q[n]?.(e); }; }, ms); return q;
    };
  };
  // __hold の間は、保存データの読み取りの往復を続け、統合と更新確認を終わらせない。待たせていれば __held になる。hold なら最初の読み込みの最初から
  const holdDb = (hold) => {
    if (hold && location.protocol !== 'about:' && !window.name.includes('holdDb')) { window.name += 'holdDb '; window.__hold = true; }
    const { getAll, get } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.getAll = function (...a) { const wait = () => { if (window.__hold) { window.__held = true; get.call(this, 'doc').onsuccess = wait; } }; if (this.transaction.db.name === 'local-todo') wait(); return getAll.apply(this, a); };
  };
  const run = async (name, fn) => {
    if (ONLY && !name.includes(ONLY)) return;
    ran++; section = name; const made = []; try { await fn(async (o) => { const c = await context(o); made.push(c); return c; }); }
    catch (e) { eq('例外なく完了', String(e.stack).split('\n').filter((l) => !/node_modules/.test(l)).slice(0, 5).join(' | '), ''); }
    for (const c of made) await c.close().catch(() => {});
  };
  const finish = () => { if (!ran) throw new Error(`実行した節がありません(ONLY=${ONLY ?? ''})`); section = '全体'; eq('コンソールエラー/警告なし', problems, []); eq('外部通信なし', external, []); eq('alert 等なし', dialogs.filter((t) => t !== 'beforeunload'), []); };
  return { eq, install, APP, BLANK, browser, finish, problems, external, dialogs, watch, context, ready, open, reload, shut, settle, idb, dump, titles, row, setDone, btn, add, edit, pick, manage, cat, addCat, editCat, delCat, catState, tagsOf, importText, overflow, notice, breaker, deaf, slowDb, holdDb, run, openAdd, closeAdd, inAdd, fillAdd, submitAdd, openEdit };
}

module.exports = { mk, old, pack, byId, start };
