// TODO とカテゴリの全般: 一覧、編集、下書き、色、JSON、保存先の故障と統合、更新時の書き出し、360px と 1000px の表示。
// `--stress 50` を付けて直接実行すると、file:// で保存と開き直しを繰り返し、消失の回数だけを調べる
const fs = require('fs');
const path = require('path');
const { FILE, HTTP, VERSION, TMP, chromium, launch, serve, fileUrl, tempDir, shot, oldVersion, ok, main, openAdd, inAdd, fillAdd, submitAdd, openEdit } = require('../lib/support');
let URL_ = fileUrl(FILE);
// 公開版 1.0(版番号の記録なし)。実際に動かしてデータを作り、新しい版で開く
const PUBLISHED_FILE = oldVersion('1.0');
let PUBLISHED = fileUrl(PUBLISHED_FILE);
// 公開版 1.0 を操作して採取した保存データ。
// before → after: TODO t2 とカテゴリ c2 を削除。sameBefore → sameLs / sameDb: ID がどちらも "1" の TODO とカテゴリのうち、TODO を削除
const V10 = {
  "before": "{\"version\":1,\"clock\":1,\"categories\":[{\"id\":\"c1\",\"name\":\"仕事\",\"color\":\"pink\",\"pos\":0,\"v\":{\"born\":[1,\"xrujrilz\"],\"name\":[1,\"xrujrilz\"],\"color\":[1,\"xrujrilz\"],\"pos\":[1,\"xrujrilz\"]}},{\"id\":\"c2\",\"name\":\"消すカテゴリ\",\"color\":\"teal\",\"pos\":1,\"v\":{\"born\":[1,\"xrujrilz\"],\"name\":[1,\"xrujrilz\"],\"color\":[1,\"xrujrilz\"],\"pos\":[1,\"xrujrilz\"]}}],\"todos\":[{\"id\":\"t1\",\"title\":\"残すTODO\",\"due\":\"2027-01-01\",\"priority\":\"high\",\"memo\":\"メモt1\",\"done\":false,\"createdAt\":1,\"v\":{\"born\":[1,\"xrujrilz\"],\"title\":[1,\"xrujrilz\"],\"due\":[1,\"xrujrilz\"],\"priority\":[1,\"xrujrilz\"],\"memo\":[1,\"xrujrilz\"],\"done\":[1,\"xrujrilz\"],\"createdAt\":[1,\"xrujrilz\"],\"c\":{\"c1\":[1,\"xrujrilz\"],\"c2\":[1,\"xrujrilz\"]}},\"categories\":[\"c1\",\"c2\"]},{\"id\":\"t2\",\"title\":\"消すTODO\",\"due\":\"2027-01-02\",\"priority\":\"high\",\"memo\":\"メモt2\",\"done\":false,\"createdAt\":2,\"v\":{\"born\":[1,\"xrujrilz\"],\"title\":[1,\"xrujrilz\"],\"due\":[1,\"xrujrilz\"],\"priority\":[1,\"xrujrilz\"],\"memo\":[1,\"xrujrilz\"],\"done\":[1,\"xrujrilz\"],\"createdAt\":[1,\"xrujrilz\"],\"c\":{\"c1\":[1,\"xrujrilz\"]}},\"categories\":[\"c1\"]}],\"gone\":{},\"cells\":{}}",
  "after": "{\"version\":1,\"clock\":8,\"categories\":[{\"id\":\"c1\",\"name\":\"仕事\",\"color\":\"pink\",\"pos\":0,\"v\":{\"born\":[1,\"xrujrilz\"],\"name\":[1,\"xrujrilz\"],\"color\":[1,\"xrujrilz\"],\"pos\":[1,\"xrujrilz\"]}}],\"todos\":[{\"id\":\"t1\",\"title\":\"残すTODO\",\"due\":\"2027-01-01\",\"priority\":\"high\",\"memo\":\"メモt1\",\"done\":false,\"createdAt\":1,\"v\":{\"born\":[1,\"xrujrilz\"],\"title\":[1,\"xrujrilz\"],\"due\":[1,\"xrujrilz\"],\"priority\":[1,\"xrujrilz\"],\"memo\":[1,\"xrujrilz\"],\"done\":[1,\"xrujrilz\"],\"createdAt\":[1,\"xrujrilz\"],\"c\":{\"c1\":[1,\"xrujrilz\"],\"c2\":[3,\"xrujrilz\"]}},\"categories\":[\"c1\"]}],\"gone\":{\"t2\":[2,\"xrujrilz\"],\"c2\":[3,\"xrujrilz\"]},\"cells\":{\"settings:filter\":{\"v\":\"all\",\"s\":[4,\"xrujrilz\"]},\"settings:sort\":{\"v\":\"due\",\"s\":[5,\"xrujrilz\"]},\"settings:category\":{\"v\":\"all\",\"s\":[6,\"xrujrilz\"]},\"draft:add\":{\"v\":{\"title\":\"公開版の下書き\",\"due\":\"\",\"priority\":\"mid\",\"categories\":[]},\"s\":[7,\"xrujrilz\"]},\"draft:edit:t1\":{\"v\":{\"memo\":\"編集の下書き\"},\"s\":[8,\"xrujrilz\"]}}}",
  "sameBefore": "{\"version\":1,\"clock\":1,\"categories\":[{\"id\":\"1\",\"name\":\"同じID\",\"color\":\"blue\",\"pos\":0,\"v\":{\"born\":[1,\"auoxxakj\"],\"name\":[1,\"auoxxakj\"],\"color\":[1,\"auoxxakj\"],\"pos\":[1,\"auoxxakj\"]}}],\"todos\":[{\"id\":\"1\",\"title\":\"消すTODO\",\"due\":\"2027-01-01\",\"priority\":\"high\",\"memo\":\"メモ1\",\"done\":false,\"createdAt\":1,\"v\":{\"born\":[1,\"auoxxakj\"],\"title\":[1,\"auoxxakj\"],\"due\":[1,\"auoxxakj\"],\"priority\":[1,\"auoxxakj\"],\"memo\":[1,\"auoxxakj\"],\"done\":[1,\"auoxxakj\"],\"createdAt\":[1,\"auoxxakj\"],\"c\":{\"1\":[1,\"auoxxakj\"]}},\"categories\":[\"1\"]},{\"id\":\"2\",\"title\":\"残すTODO\",\"due\":\"2027-01-02\",\"priority\":\"high\",\"memo\":\"メモ2\",\"done\":false,\"createdAt\":2,\"v\":{\"born\":[1,\"auoxxakj\"],\"title\":[1,\"auoxxakj\"],\"due\":[1,\"auoxxakj\"],\"priority\":[1,\"auoxxakj\"],\"memo\":[1,\"auoxxakj\"],\"done\":[1,\"auoxxakj\"],\"createdAt\":[1,\"auoxxakj\"],\"c\":{\"1\":[1,\"auoxxakj\"]}},\"categories\":[\"1\"]}],\"gone\":{},\"cells\":{}}",
  "sameLs": "{\"version\":1,\"clock\":2,\"categories\":[{\"id\":\"1\",\"name\":\"同じID\",\"color\":\"blue\",\"pos\":0,\"v\":{\"born\":[1,\"auoxxakj\"],\"name\":[1,\"auoxxakj\"],\"color\":[1,\"auoxxakj\"],\"pos\":[1,\"auoxxakj\"]}}],\"todos\":[{\"id\":\"2\",\"title\":\"残すTODO\",\"due\":\"2027-01-02\",\"priority\":\"high\",\"memo\":\"メモ2\",\"done\":false,\"createdAt\":2,\"v\":{\"born\":[1,\"auoxxakj\"],\"title\":[1,\"auoxxakj\"],\"due\":[1,\"auoxxakj\"],\"priority\":[1,\"auoxxakj\"],\"memo\":[1,\"auoxxakj\"],\"done\":[1,\"auoxxakj\"],\"createdAt\":[1,\"auoxxakj\"],\"c\":{\"1\":[1,\"auoxxakj\"]}},\"categories\":[\"1\"]}],\"gone\":{\"1\":[2,\"auoxxakj\"]},\"cells\":{}}",
  "sameDb": "{\"version\":1,\"clock\":2,\"categories\":[{\"id\":\"1\",\"name\":\"同じID\",\"color\":\"blue\",\"pos\":0,\"v\":{\"born\":[1,\"auoxxakj\"],\"name\":[1,\"auoxxakj\"],\"color\":[1,\"auoxxakj\"],\"pos\":[1,\"auoxxakj\"]}}],\"todos\":[{\"id\":\"2\",\"title\":\"残すTODO\",\"due\":\"2027-01-02\",\"priority\":\"high\",\"memo\":\"メモ2\",\"done\":false,\"createdAt\":2,\"v\":{\"born\":[1,\"auoxxakj\"],\"title\":[1,\"auoxxakj\"],\"due\":[1,\"auoxxakj\"],\"priority\":[1,\"auoxxakj\"],\"memo\":[1,\"auoxxakj\"],\"done\":[1,\"auoxxakj\"],\"createdAt\":[1,\"auoxxakj\"],\"c\":{\"1\":[1,\"auoxxakj\"]}},\"categories\":[\"1\"]}],\"gone\":{\"1\":[2,\"auoxxakj\"]},\"cells\":{}}"
};
const BLANK_FILE = path.join(TMP, 'blank.html');
let BLANK = fileUrl(BLANK_FILE);
const KEY = 'local-todo:data';
const item = (o) => ({ id: 'x', title: 't', due: '', priority: 'mid', memo: '', done: false, createdAt: 1, ...o });
const pack = (todos) => JSON.stringify({ version: 1, todos });

main(async () => {
  const stress = process.argv.includes('--stress') ? Number(process.argv[process.argv.indexOf('--stress') + 1]) : 0;
  if (HTTP && !stress) {
    const files = { '/': FILE, '/blank.html': BLANK_FILE, '/published.html': PUBLISHED_FILE };
    URL_ = await serve((url) => (files[url] ? fs.readFileSync(files[url]) : undefined));
    BLANK = URL_ + 'blank.html';
    PUBLISHED = URL_ + 'published.html';
  }
  fs.writeFileSync(BLANK_FILE, '<!DOCTYPE html><title>blank</title>');
  const browser = await launch();
  const errors = [];
  const requests = [];
  // 検証用の localStorage をページのスクリプトより先に用意し、起動時に見えた控えの有無を記録する
  const prepare = ([key, version]) => {
    if (window.name.startsWith('seed:') && !location.href.endsWith('blank.html')) {
      const entries = JSON.parse(window.name.slice(5));
      window.name = '';
      localStorage.clear();
      // 更新前の書き出しを確認しない限り、書き出し済みとして扱う
      if (!('update' in entries)) localStorage.setItem('local-todo:backup', version);
      delete entries.update;
      for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
    }
    try { window.lsAtLoad = localStorage.getItem(key) !== null; } catch { window.lsAtLoad = false; }
  };
  const ready = (p) => p.waitForSelector('#main:not([hidden])', { timeout: 10000 });
  const newCtx = async (opts = {}, init) => {
    const ctx = await browser.newContext({ locale: 'ja-JP', ...opts });
    ctx.setDefaultTimeout(5000);
    ctx.downloads = [];
    ctx.on('page', (p) => {
      p.on('download', (d) => ctx.downloads.push(d));
      p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
      p.on('pageerror', (e) => errors.push(String(e)));
      p.on('request', (r) => { if (r.url() !== URL_ && r.url() !== BLANK && r.url() !== PUBLISHED && !r.url().startsWith('blob:')) requests.push(r.url()); });
    });
    await ctx.addInitScript(prepare, [KEY, VERSION]);
    if (init) await ctx.addInitScript(init);
    return ctx;
  };
  const tab = async (ctx, init) => { const p = await ctx.newPage(); if (init) await p.addInitScript(init); return wrap(p); };
  const wrap = async (p) => { const reload = p.reload.bind(p); p.reload = async () => { await reload(); await ready(p); }; await p.goto(URL_); await ready(p); return p; };
  const open = async (opts, init) => tab(await newCtx(opts, init));
  // 利用者がタブを閉じるのと同じく、終了処理のイベントを発生させて閉じる
  const closeTab = async (p) => { const done = p.waitForEvent('close'); await p.close({ runBeforeUnload: true }); await done; };
  const titles = (p) => p.locator('.title').allTextContents();
  // IndexedDB と localStorage を指定の内容だけにして開き直す
  const reset = async (p, { ls = {}, idb = {} }) => {
    await p.goto(BLANK);
    await p.evaluate(async ([local, entries]) => {
      for (const name of ['local-todo', 'local-todo-tabs']) await new Promise((done, fail) => { const q = indexedDB.deleteDatabase(name); q.onsuccess = done; q.onerror = fail; });
      if (Object.keys(entries).length) {
        await new Promise((done, fail) => {
          const q = indexedDB.open('local-todo', 1);
          q.onupgradeneeded = () => { const st = q.result.createObjectStore('kv'); for (const [k, v] of Object.entries(entries)) st.put(v, k); };
          q.onsuccess = () => { q.result.close(); done(); }; q.onerror = fail;
        });
      }
      window.name = 'seed:' + JSON.stringify(local);
    }, [ls, idb]);
    await p.goto(URL_); await ready(p);
  };
  const dbAll = (p) => p.evaluate(() => new Promise((done, fail) => {
    const q = indexedDB.open('local-todo', 1);
    q.onerror = fail;
    q.onsuccess = () => {
      const st = q.result.transaction('kv').objectStore('kv'); const keys = st.getAllKeys(); const vals = st.getAll();
      vals.onsuccess = () => { q.result.close(); done(Object.fromEntries(keys.result.map((k, i) => [k, vals.result[i]]))); };
    };
  }));
  // 統合が終わるのを待ち、IndexedDB の内容を返す
  const settled = async (p) => {
    for (let i = 0; i < 100; i++) {
      const all = await dbAll(p);
      if (all.doc && !Object.keys(all).some((k) => k.startsWith('tab:'))) return all;
      await new Promise((done) => setTimeout(done, 30));
    }
    throw new Error('IndexedDB の統合が終わらない');
  };
  const plain = (text) => {
    const d = JSON.parse(text);
    const cs = d.categories.sort((x, y) => x.pos - y.pos || (x.id < y.id ? -1 : 1));
    return {
      categories: cs.map(({ id, name, color }) => ({ id, name, color })),
      todos: d.todos.sort((x, y) => x.createdAt - y.createdAt || (x.id < y.id ? -1 : 1))
        .map(({ v, categories, ...t }) => ({ ...t, categories: cs.map((c) => c.id).filter((id) => categories.includes(id)) })),
    };
  };
  const store = async (p) => plain((await settled(p)).doc);
  const data = async (p) => (await store(p)).todos;
  const draftKeys = async (p) => Object.entries(JSON.parse((await settled(p)).doc).cells).filter(([k, c]) => k.startsWith('draft:') && c.v !== null).map(([k]) => k);
  const seed = (p, todos) => reset(p, { ls: { [KEY]: pack(todos) } });
  // 両方の保存先への書き込みを失敗させる。window.heal() で戻す
  const breakSave = (t) => t.evaluate(() => {
    const set = Storage.prototype.setItem; const put = IDBObjectStore.prototype.put;
    window.heal = () => { Storage.prototype.setItem = set; IDBObjectStore.prototype.put = put; };
    Storage.prototype.setItem = () => { throw new Error('quota'); };
    IDBObjectStore.prototype.put = () => { throw new Error('quota'); };
  });
  const focus = (p) => p.evaluate(() => {
    const a = document.activeElement;
    return `${a.tagName}#${a.id}|${a.textContent.slice(0, 10)}|${a.closest('.item')?.querySelector('.title')?.textContent ?? ''}`;
  });
  const add = async (p, t) => { await fillAdd(p, '#add-title', t); await submitAdd(p); };

  if (stress) {
    const run = async (name, step) => {
      let lost = 0; let emptyLs = 0;
      for (let i = 0; i < stress; i++) {
        const [kept, ls] = await step(i);
        if (!kept) lost++;
        if (!ls) emptyLs++;
      }
      ok(`${name}: ${stress}回中 消失 ${lost}回 / 起動時に localStorage が空 ${emptyLs}回`, lost === 0);
    };
    const lsSeen = (p) => p.evaluate(() => window.lsAtLoad);
    const has = async (p, t) => (await titles(p)).includes(t);
    for (const wait of [0, 500]) {
      await run(`保存 ${wait}ms 後に再読み込み`, async () => {
        const p = await open(); await add(p, '保持'); await p.waitForTimeout(wait); await p.reload();
        const result = [await has(p, '保持'), await lsSeen(p)]; await p.context().close(); return result;
      });
      await run(`保存 ${wait}ms 後にタブを閉じて開き直す`, async () => {
        const c = await newCtx(); let p = await tab(c); await add(p, '保持'); await p.waitForTimeout(wait); await closeTab(p); p = await tab(c);
        const result = [await has(p, '保持'), await lsSeen(p)]; await c.close(); return result;
      });
    }
    for (const wait of [0, 500]) {
      await run(`永続プロファイル、保存 ${wait}ms 後にブラウザを再起動`, async () => {
        const dir = tempDir('profile');
        const launch = async () => { const c = await chromium.launchPersistentContext(dir); await c.addInitScript(prepare, [KEY, VERSION]); return [c, await wrap(await c.newPage())]; };
        let [c, p] = await launch(); await add(p, '保持'); await p.waitForTimeout(wait); await c.close();
        [c, p] = await launch();
        const result = [await has(p, '保持'), await lsSeen(p)]; await c.close(); fs.rmSync(dir, { recursive: true, force: true }); return result;
      });
    }
    await run('入力途中(追加と編集)で直ちに閉じて開き直す', async () => {
      const c = await newCtx(); let p = await tab(c); await add(p, '対象');
      await openEdit(p.locator('[aria-label="編集: 対象"]')); await p.fill('.edit textarea', '編集の途中'); await fillAdd(p, '#add-title', '追加の途中');
      await closeTab(p); p = await tab(c);
      const kept = await p.inputValue('#add-title') === '追加の途中' && await p.locator('.edit textarea').count() === 1 && await p.inputValue('.edit textarea') === '編集の途中';
      const result = [kept, await lsSeen(p)]; await c.close(); return result;
    });
    ok('ページのエラーなし', errors.length === 0, [...new Set(errors)].join('\n'));
    return;
  }

  // 日本時間 08:30(UTC では前日)
  let p = await open({ timezoneId: 'Asia/Tokyo', viewport: { width: 360, height: 740 } });
  await p.clock.install({ time: new Date('2026-12-25T08:30:00+09:00') });
  await p.reload();

  await add(p, '   ');
  ok('空白のみは追加不可', (await titles(p)).length === 0 && (await p.textContent('#add-error')) !== '');
  await add(p, '<img src=x onerror=alert(1)>');
  ok('Enter で追加・文字のまま表示', (await titles(p))[0] === '<img src=x onerror=alert(1)>' && await p.locator('.item img').count() === 0);
  ok('優先度の既定は中', (await p.textContent('.meta')).includes('優先度: 中'));
  const cdp = await p.context().newCDPSession(p);
  await openAdd(p); await p.focus('#add-title');
  await cdp.send('Input.imeSetComposition', { text: 'にほん', selectionStart: 3, selectionEnd: 3 });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  ok('変換中の Enter で追加されない', (await titles(p)).length === 1);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await cdp.send('Input.insertText', { text: '日本' });
  const typed = await p.inputValue('#add-title');
  await submitAdd(p);
  ok('確定後の Enter で追加', (await titles(p)).length === 2 && (await titles(p))[0] === typed, JSON.stringify([typed, await titles(p)]));
  await p.reload();
  ok('再読み込み後も保持', (await titles(p)).length === 2);
  // ここまでの古い控えが次の確認に混ざらないよう、コンテキストを分ける
  await p.context().close();
  p = await open({ timezoneId: 'Asia/Tokyo', viewport: { width: 360, height: 740 } });
  await p.clock.install({ time: new Date('2026-12-25T08:30:00+09:00') });

  await seed(p, [
    item({ id: 'a', title: '昨日', due: '2026-12-24', priority: 'low', createdAt: 1 }),
    item({ id: 'b', title: '今日', due: '2026-12-25', createdAt: 2, memo: 'ＡＢＣ メモ' }),
    item({ id: 'c', title: '明日', due: '2026-12-26', priority: 'high', createdAt: 3 }),
    item({ id: 'd', title: 'なし', createdAt: 4 }),
    item({ id: 'e', title: '済', due: '2026-12-01', priority: 'high', done: true, createdAt: 5 }),
  ]);
  const meta = async (t) => p.locator('.item', { has: p.locator('.title', { hasText: t }) }).locator('.meta').textContent();
  ok('期限表示', (await meta('昨日')).includes('期限切れ') && (await meta('今日')).includes('今日が期限') && (await meta('明日')).includes('期限: 2026/12/26(土)') && !(await meta('済')).includes('期限切れ'));
  // 1.3.0 から、並び順の初期値は期限順(#33)
  ok('初期値は期限順', await p.inputValue('#sort') === 'due' && (await titles(p)).join() === '昨日,今日,明日,なし,済', (await titles(p)).join());
  await p.selectOption('#sort', 'created');
  ok('追加順', (await titles(p)).join() === 'なし,明日,今日,昨日,済', (await titles(p)).join());
  await p.selectOption('#sort', 'due');
  ok('期限順', (await titles(p)).join() === '昨日,今日,明日,なし,済');
  await p.selectOption('#sort', 'priority');
  ok('優先度順', (await titles(p)).join() === '明日,今日,なし,昨日,済');
  ok('未完了件数', (await p.textContent('#count')) === '未完了 4件 ・ 完了 1件 ・ 期限切れ 1件');
  await p.fill('#search', 'abc'); ok('メモ検索', (await titles(p)).join() === '今日'); await p.fill('#search', '');
  await p.check('input[value=open]');
  await p.reload();
  ok('設定の保持', (await titles(p)).join() === '明日,今日,なし,昨日' && await p.inputValue('#sort') === 'priority');

  await p.focus('.item >> nth=0 >> .status'); await p.keyboard.press('Shift+Space');
  ok('行が消えたら隣へフォーカス', (await focus(p)).endsWith('|今日'), await focus(p));
  await p.check('input[value=all]');
  await p.focus('.item >> nth=0 >> .status'); await p.keyboard.press('Shift+Space');
  ok('行が移動してもフォーカス維持', (await focus(p)).endsWith('|今日') && (await titles(p))[0] === 'なし', await focus(p));

  await p.locator('[aria-label="編集: なし"]').focus(); await p.keyboard.press('Enter');
  ok('編集開始でタイトルにフォーカス', await p.evaluate(() => document.activeElement.value) === 'なし');
  await p.keyboard.press('ControlOrMeta+A'); await p.keyboard.type('変更後');   // macOS の全選択は Meta+A
  await p.fill('.edit textarea', '一行目\n二行目'); await p.fill('.edit input[type=date]', '2027-01-02'); await p.selectOption('.edit select', 'high');
  await p.screenshot({ path: shot('category-edit-360.png'), fullPage: true });
  ok('編集中 360px 横はみ出しなし', await p.evaluate(() => document.documentElement.scrollWidth <= 360));
  await p.press('.edit input[type=text]', 'Enter');
  const edited = (await data(p)).find((t) => t.id === 'd');
  ok('編集の保存', edited.title === '変更後' && edited.memo === '一行目\n二行目' && edited.due === '2027-01-02' && edited.priority === 'high');
  ok('保存後は編集ボタンにフォーカス', (await focus(p)) === 'BUTTON#|編集|変更後', await focus(p));
  await p.keyboard.press('Enter'); await p.keyboard.type('zzz'); await p.keyboard.press('Escape');
  ok('Esc で取り消し', (await titles(p)).includes('変更後') && await p.locator('.edit').count() === 0);

  const before = (await titles(p)).join();
  await p.click('[aria-label="削除: 昨日"]'); await p.click('[aria-label="削除: 変更後"]');
  ok('削除', (await titles(p)).length === 3);
  await p.click('#undo-button'); await p.click('#undo-button');
  ok('連続削除を順に元に戻す', (await titles(p)).join() === before && await p.isHidden('#undo'));
  await p.click('#clear-done');
  ok('一括削除', (await titles(p)).length === 2 && await p.isDisabled('#clear-done'));
  await p.keyboard.press('Enter');
  ok('一括削除をキーボードで元に戻す', (await titles(p)).join() === before);

  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#export')]);
  ok('書き出しファイル名はローカル日付', dl.suggestedFilename() === 'todo-backup-2026-12-25.json', dl.suggestedFilename());
  ok('書き出し内容', JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).todos.length === 5);
  const imp = async (text) => {
    await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await p.waitForFunction(() => document.querySelector('#notices').textContent || document.querySelector('#message').textContent.includes('読み込みました'));
  };
  const raw = JSON.stringify(await store(p));
  for (const bad of ['{', '[]', pack([item({ due: '2026-02-30' })]), pack([item(), item()]), pack([item({ priority: 'toString' })])]) {
    await imp(bad);
    ok('不正な読み込みを拒否: ' + (await p.textContent('#notices p')), raw === JSON.stringify(await store(p)));
  }
  await imp(pack([item({ id: 'a', title: '上書き' }), item({ id: 'new', title: '新規' })]));
  ok('統合', (await p.textContent('#message')).includes('新規 1件、上書き 1件') && (await titles(p)).length === 6 && !(await titles(p)).includes('昨日') && await p.locator('.notice').count() === 0);

  // 別タブ
  const q = await tab(p.context());
  await openEdit(p.locator('[aria-label="編集: 新規"]')); await p.fill('.edit input[type=text]', '入力途中');
  await q.click('[aria-label="削除: 新規"]');
  await add(q, '別タブ');
  await p.locator('.title', { hasText: '別タブ' }).waitFor();
  ok('別タブの変更を反映し、編集中の入力とフォーカスを維持', await p.inputValue('.edit input[type=text]') === '入力途中' && await p.evaluate(() => !!document.activeElement.closest('.edit')));
  await p.press('.edit input[type=text]', 'Enter');
  await q.locator('.title', { hasText: '入力途中' }).waitFor();
  await q.close();
  await p.clock.fastForward('16:00:00');
  ok('日付が変わると表示更新', (await p.textContent('.item:has-text("今日") .meta')).includes('期限') && await p.locator('.item', { has: p.locator('.title', { hasText: /^今日$/ }) }).locator('.today').count() === 0);
  await p.context().close();

  // 下書き
  let ctx = await newCtx();
  p = await tab(ctx);
  await seed(p, [item({ id: 'a', title: '元A', createdAt: 2 }), item({ id: 'b', title: '元B', done: true })]);
  await openEdit(p.locator('[aria-label="編集: 元A"]'));
  await p.fill('.edit input[type=text]', '下書きA'); await p.fill('.edit textarea', '下書きメモ');
  await p.fill('.edit input[type=date]', '2027-03-04'); await p.selectOption('.edit select', 'low');
  await fillAdd(p, '#add-due', '2027-01-05'); await inAdd(p, () => p.selectOption('#add-priority', 'high'));
  await fillAdd(p, '#add-title', '追加の下書き');
  await closeTab(p);                                   // デバウンス前に閉じる
  p = await tab(ctx);
  ok('閉じて開き直すと追加の下書きを復元', await p.inputValue('#add-title') === '追加の下書き' && await p.inputValue('#add-due') === '2027-01-05' && await p.inputValue('#add-priority') === 'high');
  ok('閉じて開き直すと編集の下書きを復元', await p.inputValue('.edit input[type=text]') === '下書きA' && await p.inputValue('.edit textarea') === '下書きメモ' && await p.inputValue('.edit input[type=date]') === '2027-03-04' && await p.inputValue('.edit select') === 'low');
  ok('復元を知らせ、TODO には未反映', (await p.textContent('#message')).includes('復元') && (await data(p)).length === 2 && (await data(p)).some((t) => t.title === '元A'));
  await p.screenshot({ path: shot('category-draft.png') });
  await submitAdd(p);
  ok('追加で追加の下書きだけ消える', (await draftKeys(p)).join() === 'draft:edit:a', (await draftKeys(p)).join());
  await p.press('.edit input[type=text]', 'Enter');
  ok('保存で編集の下書きが消える', (await draftKeys(p)).length === 0 && (await data(p)).find((t) => t.id === 'a').title === '下書きA');
  await openEdit(p.locator('[aria-label="編集: 元B"]')); await p.fill('.edit textarea', 'x'); await p.waitForTimeout(500);
  ok('デバウンスで下書き保存', (await draftKeys(p)).length === 1);
  await p.click('.edit >> text=キャンセル');
  ok('キャンセルで下書きが消える', (await draftKeys(p)).length === 0);
  await reset(p, { ls: { [KEY]: pack([]), 'local-todo:draft:edit:gone': '{"title":"x"}', 'local-todo:draft:add': '{壊れ' } });
  ok('対象のない下書きと壊れた下書きは破棄', (await draftKeys(p)).length === 0 && await p.locator('.edit, .notice').count() === 0 && (await p.textContent('#message')) === '');
  await fillAdd(p, '#add-title', '隠れる前');
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  ok('hidden で即時に下書き保存', (await draftKeys(p)).length === 1);
  await ctx.close();

  // 2タブ: 古いタブは storage イベントを受け取れず、古い内容を持ったまま閉じる
  ctx = await newCtx();
  p = await tab(ctx); await seed(p, [item({ id: 'a', title: '元' }), item({ id: 'z', title: '消す' })]); await p.close();
  const stale = () => {
    window.addEventListener('storage', (e) => e.stopImmediatePropagation());
    BroadcastChannel.prototype.addEventListener = () => {};
  };
  let old = await tab(ctx, stale); let fresh = await tab(ctx);
  await fillAdd(old, '#add-title', '古いタブの下書き'); await old.waitForTimeout(500);
  await add(fresh, '新しいTODO');
  ok('(前提)古いタブは未反映', !(await titles(old)).includes('新しいTODO'));
  await fillAdd(old, '#add-title', '閉じる直前の下書き');
  await closeTab(old); await fresh.reload();
  ok('古いタブを閉じても新しい TODO が残る', (await data(fresh)).some((t) => t.title === '新しいTODO') && (await data(fresh)).length === 3);
  // 古いタブに未保存の変更がある場合も、相手の変更・削除を巻き戻さない
  old = await tab(ctx, stale);
  await breakSave(old);
  await add(old, '未保存だった分');
  await openEdit(fresh.locator('[aria-label="編集: 元"]')); await fresh.fill('.edit input[type=text]', '更新後'); await fresh.press('.edit input[type=text]', 'Enter');
  await fresh.click('[aria-label="削除: 消す"]'); await add(fresh, 'さらに新しい');
  await old.evaluate(() => window.heal());
  await closeTab(old); await fresh.reload();
  const merged = (await data(fresh)).map((t) => t.title).sort().join();
  ok('未保存分だけを重ねて保存', merged === ['更新後', '新しいTODO', 'さらに新しい', '未保存だった分'].sort().join(), merged);
  await ctx.close();

  // 確認ダイアログ
  const dialogs = async (setup) => {
    const c = await newCtx(); const t = await tab(c); let n = 0;
    t.on('dialog', (d) => { n += d.type() === 'beforeunload'; d.accept(); });
    await setup(t); await closeTab(t); await c.close(); return n;
  };
  ok('保存できていれば確認なし', await dialogs(async (t) => { await add(t, 'a'); await fillAdd(t, '#add-title', '途中'); }) === 0);
  ok('TODO の保存失敗時は確認あり', await dialogs(async (t) => { await breakSave(t); await add(t, 'a'); await t.waitForTimeout(300); }) === 1);
  ok('下書きの保存失敗時は確認あり', await dialogs(async (t) => { await breakSave(t); await openAdd(t); await t.click('#add-title'); await t.keyboard.type('途中'); await t.waitForTimeout(500); }) === 1);
  ok('下書きの保存失敗後に空に戻せば確認なし', await dialogs(async (t) => { await breakSave(t); await openAdd(t); await t.click('#add-title'); await t.keyboard.type('a'); await t.waitForTimeout(500); await t.keyboard.press('Backspace'); await t.waitForTimeout(500); }) === 0);

  // 壊れたデータ
  p = await open();
  for (const [name, bad, left] of [['壊れた JSON', '{"version":1,"todos":[', 0], ['一部だけ不正', pack([item({ title: '正常' }), { id: 1 }]), 1]]) {
    await reset(p, { ls: { [KEY]: bad } });
    const kept = async () => Object.entries(await settled(p)).filter(([k]) => k.includes('corrupt')).map(([, v]) => v);
    ok(name + 'を退避して通知', (await kept()).join() === bad && (await titles(p)).length === left && await p.locator('.notice').count() === 1);
    await p.reload();
    ok(name + ': 再読み込みで重複退避しない', (await kept()).length === 1 && await p.locator('.notice').count() === 0);
  }
  await breakSave(p);
  await add(p, '保存失敗1'); await add(p, '保存失敗2');
  await p.waitForFunction(() => document.querySelector('#notices').textContent);
  ok('保存失敗を通知し画面には残す', (await titles(p)).length === 3 && (await p.textContent('#notices')).includes('保存できません'));
  await p.context().close();
  p = await open({}, () => {
    if (location.href === 'about:blank') return;
    if (!localStorage.getItem('local-todo:data')) localStorage.setItem('local-todo:data', 'broken');
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k.includes('corrupt')) throw new Error('quota'); set.call(this, k, v); };
    IDBFactory.prototype.open = () => { throw new Error('disabled'); };
  });
  await add(p, 'a');
  ok('退避失敗時は元データを残す', await p.evaluate((k) => localStorage.getItem(k), KEY) === 'broken' && (await titles(p)).length === 1);
  await p.context().close();
  p = await open({}, () => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });
    IDBFactory.prototype.open = () => { throw new Error('disabled'); };
  });
  await add(p, 'a');
  ok('両方の保存先が無効でも動作し通知', (await titles(p)).length === 1 && await p.locator('.notice').count() >= 1);
  await p.context().close();

  // ---- カテゴリ ----
  const put = (p, v) => reset(p, { ls: { [KEY]: JSON.stringify({ version: 1, ...v }) } });
  const row = (p, t) => p.locator('.item', { has: p.locator('.title', { hasText: t }) });
  const tags = async (p, t) => (await row(p, t).locator('.tag').allTextContents()).join();
  const manage = (p) => p.evaluate(() => { document.querySelector('#categories').open = true; });
  const addCat = async (p, n) => { await p.fill('#category-name', n); await p.press('#category-name', 'Enter'); };
  const editCat = (p, n) => openEdit(p.locator(`[aria-label="カテゴリを編集: ${n}"]:is(button)`));
  const cf = '#category-list form';
  const importText = async (p, text) => {
    await p.setInputFiles('#import-file', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await p.waitForFunction(() => document.querySelector('#notices').textContent || document.querySelector('#message').textContent.includes('読み込みました'));
  };
  const C = (id, name, color) => ({ id, name, color });

  ctx = await newCtx({ viewport: { width: 360, height: 900 } });
  p = await tab(ctx);
  await seed(p, [item({ id: 'a', title: '旧データ' })]);
  ok('旧版の保存データを引き継ぐ', (await titles(p)).join() === '旧データ' && (await row(p, '旧データ').textContent()).includes('カテゴリなし') && await p.locator('.notice').count() === 0);
  await manage(p);
  await addCat(p, '  '); ok('空白のみのカテゴリ名は不可', (await p.textContent('#category-error')).includes('入力'));
  await addCat(p, ' 仕事 '); await addCat(p, '仕事');
  ok('重複名は不可', (await p.textContent('#category-error')).includes('既に') && (await store(p)).categories.length === 1);
  await addCat(p, '家'); await addCat(p, '<b>x</b>');
  let cats = (await store(p)).categories;
  ok('前後の空白を除く・色を自動割り当て', cats[0].name === '仕事' && new Set(cats.map((c) => c.color)).size === 3);
  ok('カテゴリ名は文字のまま表示', await p.locator('#category-list b, #add-categories b, .tags b').count() === 0 && (await p.textContent('#category-list')).includes('<b>x</b>'));
  await openAdd(p); await p.focus('#add-title'); await p.keyboard.type('複数');
  await p.keyboard.press('Tab'); await p.keyboard.press('Space'); await p.keyboard.press('Tab'); await p.keyboard.press('Space'); await p.keyboard.press('Tab'); await p.keyboard.press('Space');
  await submitAdd(p);
  ok('キーボードで複数選んで追加', await tags(p, '複数') === '仕事,家,<b>x</b>', await tags(p, '複数'));
  await p.reload();
  ok('複数カテゴリを再読み込み後も保持', await tags(p, '複数') === '仕事,家,<b>x</b>');
  await openEdit(p.locator('[aria-label="編集: 旧データ"]')); await p.locator('.edit').getByLabel('家').check(); await p.press('.edit input[type=text]', 'Enter');
  ok('編集で設定', await tags(p, '旧データ') === '家');
  const catFilter = '#category-filter';
  await p.selectOption(catFilter, { label: '仕事' }); ok('カテゴリで絞り込み', (await titles(p)).join() === '複数');
  await p.reload(); ok('カテゴリの絞り込みを保持', (await titles(p)).join() === '複数');
  await add(p, '無所属'); ok('絞り込み外の追加を知らせる', (await p.textContent('#message')).includes('表示されません'));
  await p.selectOption(catFilter, 'none'); ok('カテゴリなしで絞り込み', (await titles(p)).join() === '無所属');
  await p.selectOption(catFilter, { label: '家' }); await p.fill('#search', '旧'); ok('検索と併用', (await titles(p)).join() === '旧データ'); await p.fill('#search', '');

  await manage(p);
  await editCat(p, '家'); await p.fill(cf + ' input[type=text]', '仕事'); await p.press(cf + ' input[type=text]', 'Enter');
  ok('名前変更でも重複は不可', (await p.textContent(cf + ' .error')).includes('既に'));
  await p.fill(cf + ' input[type=text]', '自宅'); await p.focus(cf + ' input[type=radio]:checked'); await p.keyboard.press('ArrowRight');
  await p.screenshot({ path: shot('category-manage-360.png'), fullPage: true });
  ok('管理画面 360px 横はみ出しなし', await p.evaluate(() => document.documentElement.scrollWidth <= 360));
  const wasColor = cats[1].color;
  await p.click(cf + ' button[type=submit]');
  let home = (await store(p)).categories[1];
  ok('名前と色の変更', home.name === '自宅' && home.color !== wasColor && await tags(p, '旧データ') === '自宅');
  await p.reload();
  ok('色の再読み込み後の保持', await row(p, '旧データ').locator('.tag').getAttribute('data-color') === home.color);
  await manage(p);
  const snap = JSON.stringify(await store(p));
  await p.click('[aria-label="カテゴリを削除: 自宅"]');
  ok('削除したカテゴリだけを外し、絞り込みを「すべて」に戻す', await tags(p, '複数') === '仕事,<b>x</b>' && await tags(p, '旧データ') === '' && (await titles(p)).length === 3 && await p.inputValue(catFilter) === 'all');
  await p.keyboard.press('Enter');
  ok('カテゴリ・色・割り当てを元に戻す', JSON.stringify(await store(p)) === snap);

  // JSON
  const [cdl] = await Promise.all([p.waitForEvent('download'), p.click('#export')]);
  const out = fs.readFileSync(await cdl.path(), 'utf8');
  await reset(p, {});
  await importText(p, out);
  ok('JSON の往復(複数カテゴリと色)', JSON.stringify(await store(p)) === snap);
  await importText(p, JSON.stringify({ version: 1, categories: [C('other', ' 自宅 ', 'pink'), C('n1', '新', 'url(x)'), { id: 'n2', name: '色なし' }], todos: [item({ id: 'm', title: '取込', categories: ['other', 'other', 'n1', '不明'] })] }));
  let st = await store(p);
  ok('同名カテゴリを統合し、重複と不明な参照だけを外す', st.categories.length === 5 && await tags(p, '取込') === '自宅,新' && st.todos.find((t) => t.id === 'm').categories.length === 2);
  ok('読み込んだ色を反映し、不正・欠落した色は既定にする', st.categories.find((c) => c.name === '自宅').color === 'pink' && st.categories.filter((c) => c.color === 'gray').length === 2);
  await importText(p, pack([item({ id: 'm', title: '取込2' })]));
  ok('旧形式の JSON を読め、既存の割り当てを残す', await tags(p, '取込2') === '自宅,新');
  const keepRaw = JSON.stringify(await store(p));
  for (const bad of [{ categories: {}, todos: [] }, { categories: [C('a', ' ')], todos: [] }, { categories: [C('a', 'x'), C('b', ' x ')], todos: [] }, { categories: [], todos: [item({ categories: 'a' })] }]) {
    await importText(p, JSON.stringify({ version: 1, ...bad }));
    ok('不正なカテゴリを拒否: ' + (await p.textContent('#notices p')), JSON.stringify(await store(p)) === keepRaw);
  }
  await put(p, { categories: [C('c', '保存済み', 'javascript:x'), { id: 'd', name: '色なし' }], todos: [item({ categories: ['c', 'gone', 'c'] })] });
  ok('保存データの不正な色・参照をエラーにしない', await p.locator('.notice').count() === 0 && await tags(p, 't') === '保存済み' && await p.getAttribute('.tag', 'data-color') === 'gray');
  await ctx.close();

  // 下書き
  ctx = await newCtx(); p = await tab(ctx);
  const base3 = [C('x', 'X', 'blue'), C('y', 'Y', 'green'), C('z', 'Z', 'pink')];
  await put(p, { categories: base3, todos: [item({ id: 'a', title: '元', categories: ['x'] })] });
  await openEdit(p.locator('[aria-label="編集: 元"]'));
  for (const n of ['Y', 'Z']) { await p.locator('.edit').getByLabel(n, { exact: true }).check(); await inAdd(p, () => p.locator('#add-categories').getByLabel(n, { exact: true }).check()); }
  await p.locator('.edit').getByLabel('X', { exact: true }).uncheck();
  await closeTab(p); p = await tab(ctx);
  const picked = (sel) => p.locator(sel + ' .option:has(input:checked)').allTextContents().then((a) => a.join());
  ok('複数カテゴリの下書きを復元', await picked('#add-categories') === 'Y,Z' && await picked('.edit') === 'Y,Z' && await tags(p, '元') === 'X');
  await reset(p, { ls: {
    [KEY]: JSON.stringify({ version: 1, categories: base3.filter((c) => c.id !== 'y'), todos: [item({ id: 'a', title: '元', categories: ['x'] })] }),
    'local-todo:draft:add': '{"title":"","due":"","priority":"mid","categories":["y","z"]}',
    'local-todo:draft:edit:a': '{"categoriesAdded":["y","z"],"categoriesRemoved":["x"]}',
    'local-todo:settings': '{"filter":"open","sort":"due","category":"id:z"}',
  } });
  ok('旧版の設定を引き継ぐ', await p.isChecked('input[value=open]') && await p.inputValue('#sort') === 'due' && await p.inputValue('#category-filter') === 'id:z');
  ok('下書きの消えたカテゴリだけを外す', await picked('#add-categories') === 'Z' && await picked('.edit') === 'Z');
  await p.press('.edit input[type=text]', 'Enter'); ok('下書きのカテゴリを保存', await tags(p, '元') === 'Z');

  // 別タブ(直前の確認の古い控えが混ざらないよう、コンテキストを分ける)
  await ctx.close(); ctx = await newCtx(); p = await tab(ctx);
  await put(p, { categories: base3, todos: [item({ id: 'a', title: '元', categories: ['x'] })] });
  fresh = await tab(ctx); await manage(fresh); await manage(p);
  await openEdit(p.locator('[aria-label="編集: 元"]')); await p.locator('.edit').getByLabel('Z', { exact: true }).check();
  await editCat(fresh, 'X'); await fresh.locator(cf).getByLabel('紫').check(); await fresh.press(cf + ' input[type=text]', 'Enter');
  await p.locator('#category-list .tag[data-color=purple]').waitFor();
  ok('色を別タブに反映', await p.locator('.edit .option').first().getAttribute('data-color') === 'purple');
  await openEdit(fresh.locator('[aria-label="編集: 元"]')); await fresh.locator('.edit').getByLabel('Y', { exact: true }).check(); await fresh.press('.edit input[type=text]', 'Enter');
  await p.waitForFunction(() => document.querySelectorAll('.edit .option input:checked').length === 3);
  await p.press('.edit input[type=text]', 'Enter');
  ok('両タブで足したカテゴリが残る', await tags(p, '元') === 'X,Y,Z');
  await p.close();
  // 古いタブ(反映を遮断)に未保存の変更がある場合
  old = await tab(ctx, stale); await manage(old);
  await editCat(old, 'Y');                                // 編集を開いたまま、相手が色を変える
  await editCat(fresh, 'Y'); await fresh.locator(cf).getByLabel('茶').check(); await fresh.press(cf + ' input[type=text]', 'Enter');
  await old.fill(cf + ' input[type=text]', 'Y2'); await old.press(cf + ' input[type=text]', 'Enter');
  st = await store(fresh);
  ok('古いタブの名前変更が新しい色を巻き戻さない', st.categories[1].name === 'Y2' && st.categories[1].color === 'brown', JSON.stringify(st.categories));
  await breakSave(old);
  await addCat(old, '同名'); await old.click('.item .status', { button: 'right' });
  await openEdit(old.locator('[aria-label="編集: 元"]')); await old.locator('.edit').getByLabel('同名').check(); await old.press('.edit input[type=text]', 'Enter');
  await fresh.locator('#category-list .tag', { hasText: 'Y2' }).waitFor();
  await addCat(fresh, '同名'); await addCat(fresh, '新規'); await editCat(fresh, 'Z'); await fresh.locator(cf).getByLabel('水色').check(); await fresh.press(cf + ' input[type=text]', 'Enter');
  await fresh.click('[aria-label="カテゴリを削除: X"]');
  await openEdit(fresh.locator('[aria-label="編集: 元"]')); await fresh.locator('.edit').getByLabel('新規').check(); await fresh.press('.edit input[type=text]', 'Enter');
  await old.evaluate(() => window.heal()); await closeTab(old); await fresh.reload();
  st = await store(fresh);
  const nameOf = (id) => st.categories.find((c) => c.id === id).name;
  ok('未保存のタブを閉じても相手のカテゴリ・色・割り当てを巻き戻さない',
    st.categories.map((c) => c.name).join() === 'Y2,Z,同名,新規' && st.categories[1].color === 'sky' && st.todos[0].done && st.todos[0].categories.map(nameOf).join() === 'Y2,Z,同名,新規', JSON.stringify(st));
  await ctx.close();

  // ---- 二重保存 ----
  ctx = await newCtx(); p = await tab(ctx);
  const text = async () => (await settled(p)).doc;
  await put(p, { categories: base3, todos: ['残す', '消す', '直す'].map((t, i) => item({ id: 'k' + i, title: t, createdAt: i + 1, categories: ['x', 'y'] })) });
  const T1 = await text();                                 // 古い内容
  await manage(p);
  await p.click('[aria-label="削除: 消す"]'); await p.click('[aria-label="カテゴリを削除: Y"]');
  await editCat(p, 'X'); await p.locator(cf).getByLabel('茶').check(); await p.press(cf + ' input[type=text]', 'Enter');
  await openEdit(p.locator('[aria-label="編集: 直す"]')); await p.fill('.edit input[type=text]', '直した'); await p.press('.edit input[type=text]', 'Enter');
  await p.selectOption('#sort', 'due'); await fillAdd(p, '#add-title', '下書き'); await p.waitForTimeout(500);
  const T2 = await text();                                 // 新しい内容
  const want = JSON.stringify(plain(T2));
  const isNew = async () => JSON.stringify(await store(p)) === want && (await titles(p)).slice().sort().join() === ['残す', '直した'].sort().join()
    && await p.inputValue('#sort') === 'due' && await p.inputValue('#add-title') === '下書き' && await p.evaluate((k) => localStorage.getItem(k), KEY) === (await settled(p)).doc;
  const legacyOf = (t) => JSON.stringify({ version: 1, ...plain(t) });
  for (const [name, state] of Object.entries({
    'localStorage だけ消えた': { idb: { doc: T2 } },
    'IndexedDB だけ消えた': { ls: { [KEY]: T2 } },
    'localStorage が古い': { ls: { [KEY]: T1 }, idb: { doc: T2 } },
    'IndexedDB が古い': { ls: { [KEY]: T2 }, idb: { doc: T1 } },
    '統合前の書き込みだけが新しい': { ls: { [KEY]: T1 }, idb: { doc: T1, 'tab:zzz': T2 } },
    '旧形式の古い控えが残っている': { ls: { [KEY]: legacyOf(T1) }, idb: { doc: T2 } },
    '空の控えが残っている': { ls: { [KEY]: pack([]) }, idb: { doc: T2 } },
  })) {
    await reset(p, state);
    ok(`${name}: 復元し、削除済みは復活せず、両方の保存先がそろう`, await isNew() && await p.locator('.notice').count() === 0, JSON.stringify(await store(p)));
  }
  for (const [name, state] of Object.entries({
    'localStorage が壊れた': { ls: { [KEY]: '{broken' }, idb: { doc: T2 } },
    'IndexedDB が壊れた': { ls: { [KEY]: T2 }, idb: { doc: '{broken' } },
  })) {
    await reset(p, state);
    ok(`${name}: もう片方から復元し、元データを退避して知らせる`, await isNew() && (await p.textContent('.notice')).includes('もう片方')
      && Object.entries(await settled(p)).some(([k, v]) => k.includes('corrupt') && v === '{broken'));
  }
  // 別々に進んだ2つの控え
  await reset(p, { idb: { doc: T1 } }); await p.click('.item:has-text("残す") .status', { button: 'right' }); const A = await text();
  await reset(p, { idb: { doc: T1 } }); await openEdit(p.locator('[aria-label="編集: 残す"]')); await p.fill('.edit textarea', 'メモ'); await p.press('.edit input[type=text]', 'Enter'); await p.click('[aria-label="削除: 消す"]'); const B = await text();
  const mergedBoth = [];
  for (const [ls, idb] of [[A, B], [B, A]]) { await reset(p, { ls: { [KEY]: ls }, idb: { doc: idb } }); mergedBoth.push(JSON.stringify(await store(p))); }
  const kept0 = JSON.parse(mergedBoth[0]).todos;
  ok('別々に進んだ内容は両方の変更を残し、順序によらず同じ結果', mergedBoth[0] === mergedBoth[1] && kept0.length === 2 && kept0[0].done && kept0[0].memo === 'メモ');
  // 開いている間に控えだけが消えた・古くなった
  await reset(p, { idb: { doc: T2 } });
  await p.evaluate(() => localStorage.clear()); await add(p, '控え消失後');
  ok('使用中に控えが消えても他の TODO を失わない', (await data(p)).length === 3 && plain(await p.evaluate((k) => localStorage.getItem(k), KEY)).todos.length === 3);
  await p.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, T1]); await add(p, '控え後退後');
  ok('使用中に控えが古くなっても削除済みは復活しない', (await data(p)).length === 4 && !(await titles(p)).includes('消す'));
  // storage イベントなしの反映
  const q2 = await tab(ctx, () => window.addEventListener('storage', (e) => e.stopImmediatePropagation()));
  await add(p, '通知で届く'); await q2.locator('.title', { hasText: '通知で届く' }).waitFor();
  ok('storage イベントが届かなくても別タブに反映', true);
  await q2.close(); await ctx.close();
  // 片方が使えない
  p = await open({}, () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }));
  await add(p, 'DBだけ'); await p.reload();
  ok('localStorage が使えなくても保持し、控えめに知らせる', (await titles(p)).join() === 'DBだけ' && await p.locator('.notice').count() === 0 && (await p.textContent('#store-status')).includes('localStorage'));
  await p.context().close();
  p = await open({}, () => { IDBFactory.prototype.open = () => { throw new Error('disabled'); }; });
  await add(p, '控えだけ');
  const lsText = await p.evaluate((k) => localStorage.getItem(k), KEY);
  await p.goto(BLANK); await p.evaluate(([k, v]) => { window.name = 'seed:' + JSON.stringify({ [k]: v }); }, [KEY, lsText]); await p.goto(URL_); await ready(p);
  ok('IndexedDB が使えなくても控えから復元し、控えめに知らせる', (await titles(p)).join() === '控えだけ' && await p.locator('.notice').count() === 0 && (await p.textContent('#store-status')).includes('IndexedDB'));
  let asked = 0; p.on('dialog', (d) => { asked++; d.accept(); }); await add(p, 'もう1件'); await closeTab(p);
  ok('片方だけの失敗では確認を出さない', asked === 0); await p.context().close();
  p = await open({}, () => {
    if (location.href === 'about:blank') return;
    if (!localStorage.getItem('local-todo:data')) localStorage.setItem('local-todo:data', 'broken');
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k.includes('corrupt')) throw new Error('quota'); set.call(this, k, v); };
  });
  ok('localStorage に退避できなければ IndexedDB に退避', Object.entries(await settled(p)).some(([k, v]) => k.includes('corrupt') && v === 'broken') && (await p.textContent('.notice')).includes('IndexedDB'));
  await p.context().close();

  // ---- ID が同じ TODO とカテゴリ ----
  const names = async (p) => { const d = await store(p); return [d.todos.map((t) => t.title), d.categories.map((c) => c.name)].map((x) => x.join()).join(' / '); };
  for (const [label, act, want] of [
    ['カテゴリを削除', async () => p.click('[aria-label="カテゴリを削除: 共通"]'), 'イ,ロ / '],
    ['カテゴリを削除して元に戻す', async () => { await p.click('[aria-label="カテゴリを削除: 共通"]'); await p.click('#undo-button'); }, 'イ,ロ / 共通'],
    ['TODO を削除', async () => p.click('[aria-label="削除: イ"]'), 'ロ / 共通'],
    ['TODO を削除して元に戻す', async () => { await p.click('[aria-label="削除: イ"]'); await p.click('#undo-button'); }, 'イ,ロ / 共通'],
  ]) {
    p = await open();
    await importText(p, JSON.stringify({ version: 1, categories: [C('1', '共通', 'blue')], todos: [item({ id: '1', title: 'イ', createdAt: 1, categories: ['1'] }), item({ id: '2', title: 'ロ', createdAt: 2, categories: ['1'] })] }));
    await manage(p); await act(); await settled(p); await p.reload();
    ok(`同じ ID: ${label}`, await names(p) === want, await names(p));
    await p.context().close();
  }

  // ---- 公開版の保存データの引き継ぎ ----
  ctx = await newCtx(); p = await tab(ctx);
  for (const [label, state, want] of [
    ['両方が最新', { ls: { [KEY]: V10.after }, idb: { doc: V10.after } }, '残すTODO / 仕事'],
    ['控えが削除前', { ls: { [KEY]: V10.before }, idb: { doc: V10.after } }, '残すTODO / 仕事'],
    ['IndexedDB が削除前', { ls: { [KEY]: V10.after }, idb: { doc: V10.before } }, '残すTODO / 仕事'],
    ['同じ ID の TODO を削除', { ls: { [KEY]: V10.sameLs }, idb: { doc: V10.sameDb } }, '残すTODO / 同じID'],
    ['同じ ID、控えが削除前', { ls: { [KEY]: V10.sameBefore }, idb: { doc: V10.sameDb } }, '残すTODO / 同じID'],
    ['同じ ID、IndexedDB が削除前', { ls: { [KEY]: V10.sameLs }, idb: { doc: V10.sameBefore } }, '残すTODO / 同じID'],
  ]) {
    await reset(p, state);
    const first = await names(p);
    ok(`公開版データ(${label}): 削除済みは復活せず、無関係な項目は残る`, first === want && await p.locator('.notice').count() === 0, first);
    if (label === '両方が最新') {
      const t = (await data(p))[0];
      ok('公開版の全項目・設定・下書きを引き継ぐ', t.id === 't1' && t.due === '2027-01-01' && t.priority === 'high' && t.memo === 'メモt1' && t.createdAt === 1 && t.categories.join() === 'c1'
        && (await store(p)).categories[0].color === 'pink' && await p.inputValue('#sort') === 'due' && await p.inputValue('#add-title') === '公開版の下書き' && await p.inputValue('.edit textarea') === '編集の下書き');
    }
  }
  // 公開版が書き戻した(種類の区別がない)内容と混ざっても、削除は保たれる
  await reset(p, { idb: { doc: V10.before } });
  await p.click('[aria-label="削除: 消すTODO"]');
  const back = JSON.parse((await settled(p)).doc);
  ok('公開版のタブにも伝わる形式で削除を記録', 't2' in back.gone && 't2' in back.gones.todos);
  delete back.gones;
  await reset(p, { ls: { [KEY]: V10.before }, idb: { doc: JSON.stringify(back) } });
  ok('公開版が書き戻した後も削除済みは復活しない', await names(p) === '残すTODO / 仕事,消すカテゴリ', await names(p));
  await ctx.close();

  // ---- カテゴリ管理欄の下書き ----
  ctx = await newCtx(); p = await tab(ctx);
  await put(p, { categories: [C('x', 'X', 'blue'), C('y', 'Y', 'green')], todos: [item({ id: 'a', title: '元', categories: ['x'] })] });
  await manage(p); await editCat(p, 'X'); await p.fill(cf + ' input[type=text]', 'X改'); await p.locator(cf).getByLabel('茶').check(); await p.fill('#category-name', '新しい名前');
  await closeTab(p); p = await tab(ctx);
  ok('カテゴリ管理欄の下書きを復元', await p.isVisible('#category-name') && await p.inputValue('#category-name') === '新しい名前' && await p.inputValue(cf + ' input[type=text]') === 'X改' && await p.isChecked(cf + ' input[value=brown]') && (await p.textContent('#message')).includes('復元'));
  ok('カテゴリの下書きは未反映', JSON.stringify((await store(p)).categories.map((c) => [c.name, c.color])) === '[["X","blue"],["Y","green"]]');
  await p.press('#category-name', 'Enter');
  ok('カテゴリの追加で追加の下書きだけ消える', (await draftKeys(p)).join() === 'draft:category:edit:x' && (await store(p)).categories.length === 3);
  await p.press(cf + ' input[type=text]', 'Enter');
  ok('カテゴリの保存で下書きが消える', (await draftKeys(p)).length === 0 && JSON.stringify((await store(p)).categories[0]) === '{"id":"x","name":"X改","color":"brown"}');
  await editCat(p, 'Y'); await p.locator(cf).getByLabel('紫').check(); await p.waitForTimeout(500);
  ok('色だけの変更も下書きになる', (await draftKeys(p)).join() === 'draft:category:edit:y');
  await p.locator(cf).getByText('キャンセル').click(); ok('キャンセルで下書きが消える(カテゴリ)', (await draftKeys(p)).length === 0);
  await p.fill('#category-name', '途中'); await p.waitForTimeout(500); await p.fill('#category-name', ''); await p.waitForTimeout(500);
  ok('空に戻すと下書きが消える(カテゴリ)', (await draftKeys(p)).length === 0);
  await editCat(p, 'Y'); await p.fill(cf + ' input[type=text]', '途中'); await p.waitForTimeout(500);
  fresh = await tab(ctx); await fresh.locator(cf).getByText('キャンセル').click(); await fresh.click('[aria-label="カテゴリを削除: Y"]');
  await p.waitForFunction(() => document.querySelector('#message').textContent.includes('削除されました'));
  await closeTab(p); await closeTab(fresh); p = await tab(ctx);
  ok('対象が消えたカテゴリの下書きは破棄', (await draftKeys(p)).length === 0 && await p.locator(cf).count() === 0 && (await store(p)).categories.length === 2);
  await ctx.close();

  // ---- 通知でフォームが動かない ----
  const breaker = (which) => {
    window.down = which;
    const set = Storage.prototype.setItem; Storage.prototype.setItem = function (...a) { if (window.down.includes('ls')) throw new Error('quota'); return set.apply(this, a); };
    const { open: openDb } = IDBFactory.prototype; IDBFactory.prototype.open = function (...a) { if (window.down.includes('db')) throw new Error('db'); return openDb.apply(this, a); };
    const { transaction } = IDBDatabase.prototype; IDBDatabase.prototype.transaction = function (...a) { if (window.down.includes('db')) throw new Error('db'); return transaction.apply(this, a); };
  };
  const place = (p) => p.evaluate(() => ['#add-open', '#search', '#category-form button', '#list-heading', '#list', '#export'].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().top + scrollY)).join());
  for (const width of [360, 1000]) {
    for (const down of ['ls db', 'ls', 'db']) {
      p = await open({ viewport: { width, height: 700 } }); await p.evaluate(breaker, ''); await manage(p);
      const at = await place(p); await p.evaluate((d) => { window.down = d; }, down);
      // 追加の入力画面(モーダル)の中の「追加」を押す。本文と、押しているボタンの位置が変わらないこと
      const submit = p.locator('#add-form button[type=submit]'); await openAdd(p); const b = await submit.boundingBox();
      await p.fill('#add-title', '押下中'); await p.mouse.move(b.x + 20, b.y + 20); await p.waitForTimeout(150); await p.mouse.down(); await p.waitForTimeout(500);
      const during = await place(p), pressed = await submit.boundingBox(); await p.mouse.up();
      await p.waitForFunction(() => !!document.querySelector('#store-status').textContent || !!document.querySelector('#notices').textContent);
      ok(`${width}px 保存失敗(${down})の通知で位置が変わらず、押下中のクリックも成立`, during === at && pressed.y === b.y && (await titles(p)).join() === '押下中' && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.context().close();
    }
    p = await open({ viewport: { width, height: 700 } }); await manage(p); const at = await place(p);
    await importText(p, '{'); const shown = await place(p); await p.locator('#notices').getByText('閉じる').click();
    ok(`${width}px 読み込み失敗の通知で位置が変わらない`, shown === at && await place(p) === at); await p.context().close();
  }
  // 画面下のボタンを押している間は、重なる通知を出さない
  p = await open({ viewport: { width: 360, height: 400 } }); await p.evaluate(breaker, 'ls db');
  // 1.3.0 から「追加」はモーダルの中にある。高さの低い画面で、画面の下端にある「追加」を押す
  await openAdd(p); await p.fill('#add-title', '下端'); await p.locator('#add-form button[type=submit]').evaluate((b) => b.scrollIntoView({ block: 'end' }));
  const low = await p.locator('#add-form button[type=submit]').boundingBox();
  await p.mouse.move(low.x + 20, low.y + 20); await p.mouse.down(); await p.waitForTimeout(600); await p.mouse.up(); await p.waitForTimeout(100);
  ok('通知が重なる位置のボタンでも押下中のクリックが成立', low.y > 300 && (await titles(p)).join() === '下端' && (await p.textContent('#notices')).includes('保存できません'), JSON.stringify([low, await titles(p), await p.textContent('#notices')]));
  await p.context().close();

  // ---- 両方の失敗後、片方だけ復旧してすぐ閉じる ----
  for (const heal of ['db', 'ls']) {
    let kept = 0;
    for (let i = 0; i < 15; i++) {
      const c = await newCtx(); let t = await tab(c); await t.evaluate(breaker, 'ls db'); t.on('dialog', (d) => d.accept());
      await add(t, '復旧前'); await t.waitForTimeout(100);
      await t.evaluate((d) => { window.down = d; }, heal === 'db' ? 'ls' : 'db');
      // file:// の localStorage は控え自体が失われることがあるため、閉じた時点の内容で判断する
      if (heal === 'ls') { await t.evaluate(() => window.dispatchEvent(new Event('pagehide'))); kept += (await t.evaluate((k) => localStorage.getItem(k), KEY)).includes('復旧前'); } else { await closeTab(t); t = await tab(c); kept += (await titles(t)).includes('復旧前'); }
      await c.close();
    }
    ok(`両方の失敗後に ${heal} だけ復旧して閉じても残る(15回中 ${kept}回)`, kept === 15);
  }

  // ---- 版の更新時の書き出し ----
  const readDl = async (d) => JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
  // 1.2.0 から書き出しに増えた status は、done と合っていることを確かめてから除いて比べる
  // 更新番号付きの書き出し(1.3.0 より後)に増えた更新番号などは除き、比べる項目だけを取り出す
  const only = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
  const base = (d) => [d.categories?.map((c) => only(c, ['id', 'name', 'color'])), d.todos.map(({ status, ...t }) => only(status === undefined || status === (t.done ? 'close' : 'open') ? t : { ...t, status }, ['id', 'title', 'due', 'priority', 'memo', 'done', 'createdAt', 'status', 'categories']))];
  const same = (a, b) => JSON.stringify(base(a)) === JSON.stringify(base(b));
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  if (fs.readFileSync(PUBLISHED_FILE, 'utf8').includes('APP_VERSION')) throw new Error('旧版が 1.0 ではない');
  // 公開版を実際に操作してデータを作り、公開版自身の書き出しを正解とする
  const usePublished = async (c) => {
    const t = await c.newPage(); await t.goto(PUBLISHED); await ready(t);
    await importText(t, JSON.stringify({ version: 1, categories: [C('p1', '仕事', 'pink'), C('p2', '<b>家</b>', 'teal')], todos: [1, 2, 3].map((i) => item({ id: 'p' + i, title: '公開' + i, memo: '一行目\n二行目', due: '2027-02-0' + i, priority: 'high', done: i === 3, createdAt: i, categories: ['p1', 'p2'].slice(0, i) })) }));
    await t.click('[aria-label="削除: 公開2"]'); await t.waitForTimeout(400);
    const [d] = await Promise.all([t.waitForEvent('download'), t.click('#export')]);
    const truth = await readDl(d); await closeTab(t); c.downloads.length = 0;
    return truth;
  };
  ctx = await newCtx(); const truth = await usePublished(ctx);
  p = await tab(ctx); await p.waitForTimeout(500);
  ok('公開版から更新すると1回書き出す', ctx.downloads.length === 1 && ctx.downloads[0].suggestedFilename().startsWith(`todo-backup-before-update-${VERSION}-`) && /-\d{4}-\d\d-\d\d-\d{6}\.json$/.test(ctx.downloads[0].suggestedFilename()), ctx.downloads.map((d) => d.suggestedFilename()).join());
  const saved = await readDl(ctx.downloads[0]);
  ok('書き出しは公開版の書き出しと同じ内容', truth.todos.length === 2 && same(saved, truth));
  ok('書き出しを始めたことを知らせる', (await p.textContent('#notices')).includes('始めました') && !(await p.textContent('#notices')).includes('書き出しました'));
  await p.screenshot({ path: shot('category-update.png') });
  await p.click('[aria-label="削除: 公開1"]'); await add(p, '更新後の追加');
  const [again] = await Promise.all([p.waitForEvent('download'), p.locator('#notices').getByText('更新前のデータを書き出す').click()]);
  ok('変更後も、ボタンは更新前の内容を書き出す', same(await readDl(again), truth));
  await p.locator('#notices').getByText('閉じる').click(); ok('更新の通知を閉じられる', (await p.textContent('#notices')) === '');
  ctx.downloads.length = 0;
  await p.reload(); await p.reload(); await closeTab(p); p = await tab(ctx); const second = await tab(ctx); await pause(500);
  ok('再読み込み・開き直し・2つ目のタブでは繰り返さない', ctx.downloads.length === 0 && (await p.textContent('#notices')) === '');
  await second.close(); const upgraded = (await settled(p)).doc;
  for (const [label, state] of [['控えだけ', { ls: { [KEY]: upgraded, update: '' } }], ['IndexedDB だけ', { ls: { update: '' }, idb: { doc: upgraded } }]]) {
    await reset(p, state); await pause(300); ok(`更新後に${label}が残った場合も繰り返さない`, ctx.downloads.length === 0);
  }
  await reset(p, {}); await importText(p, JSON.stringify(saved));
  ok('書き出した JSON から完全に復元', same(await store(p), truth));
  for (const [label, state] of [['控えだけ', { ls: { [KEY]: V10.after, update: '' } }], ['IndexedDB だけ', { ls: { update: '' }, idb: { doc: V10.after } }], ['控えが古い', { ls: { [KEY]: V10.before, update: '' }, idb: { doc: V10.after } }]]) {
    ctx.downloads.length = 0; await reset(p, state); await pause(300);
    const once = ctx.downloads.length === 1 && same(await readDl(ctx.downloads[0]), plain(V10.after));
    await p.reload(); await pause(300);
    ok(`公開版のデータ(${label})でも1回だけ、正しい内容を書き出す`, once && ctx.downloads.length === 1, String(ctx.downloads.length));
  }
  ctx.downloads.length = 0;
  const other = JSON.parse(upgraded); other.cells['app:version'].v = '1.0.9';
  await reset(p, { ls: { update: '' }, idb: { doc: JSON.stringify(other) } }); await pause(300);
  ok('記録と違う版からの更新でも書き出す', ctx.downloads.length === 1);
  await ctx.close();

  let twice = 0;
  for (let i = 0; i < 10; i++) {
    const c = await newCtx(); await usePublished(c);
    await Promise.all([tab(c), tab(c), tab(c)]); await pause(400); if (c.downloads.length !== 1) twice++; await c.close();
  }
  ok('3タブを同時に開いても1回だけ(10回)', twice === 0, String(twice));

  ctx = await newCtx(); p = await tab(ctx); await pause(300);
  const versionOf = async () => JSON.parse((await settled(p)).doc).cells['app:version']?.v;
  ok('データなしなら書き出さず、版だけ記録', ctx.downloads.length === 0 && (await p.textContent('#notices')) === '' && await versionOf() === VERSION);
  await add(p, '初めて'); await p.reload(); await pause(300); ok('新しい版で使い始めた後も書き出さない', ctx.downloads.length === 0); await ctx.close();

  for (const [label, opts, init, starts] of [
    ['書き出し処理の例外', {}, () => { URL.createObjectURL = () => { throw new Error('blocked'); }; }, false],
    ['ブラウザによる拒否', { acceptDownloads: false }, null, true],
  ]) {
    ctx = await newCtx(opts); const t = await ctx.newPage(); await t.goto(PUBLISHED); await ready(t); await add(t, '残る'); await closeTab(t);
    p = await tab(ctx, init); await add(p, '続けて使える'); const text = await p.textContent('#notices'); await p.reload();
    ok(`${label}: データを失わず使え、書き出しボタンを出す`, (await titles(p)).slice().sort().join() === ['残る', '続けて使える'].sort().join() && text.includes('更新前のデータを書き出す') && text.includes('始めました') === starts, text);
    await ctx.close();
  }
  // 済みの記録をどこにも残せない場合は、開くたびに繰り返さないよう自動では書き出さない
  ctx = await newCtx(); await usePublished(ctx);
  p = await tab(ctx, () => { Storage.prototype.setItem = () => { throw new Error('quota'); }; IDBObjectStore.prototype.put = () => { throw new Error('quota'); }; }); await pause(300);
  const [manual] = await Promise.all([p.waitForEvent('download'), p.locator('#notices').getByText('更新前のデータを書き出す').click()]);
  ok('保存できない環境では自動で書き出さず、ボタンから書き出せる', ctx.downloads.length === 1 && same(await readDl(manual), truth));
  await ctx.close();

  // コントラストと多数のカテゴリ
  for (const scheme of ['light', 'dark']) {
    p = await open({ viewport: { width: 360, height: 900 }, colorScheme: scheme });
    const many = Array.from({ length: 20 }, (_, i) => C('c' + i, i === 0 ? 'とても長いカテゴリ名'.repeat(6) : i === 1 ? 'x'.repeat(80) : 'カテゴリ' + i, ['blue', 'green', 'purple', 'brown', 'sky', 'pink', 'olive', 'teal', 'gray'][i % 9]));
    await put(p, { categories: many, todos: [item({ id: 'a', title: '多数', due: '2020-01-01', priority: 'high', categories: many.map((c) => c.id) }), item({ id: 'b', title: '少数', categories: ['c2', 'c3'] })] });
    ok(`${scheme} 多数のカテゴリを全部表示して横はみ出しなし`, await row(p, '多数').locator('.tag').count() === 20 && await p.evaluate(() => document.documentElement.scrollWidth <= 360 && [...document.querySelectorAll('.tag, .option')].every((e) => e.getBoundingClientRect().right <= 360)));
    await row(p, '多数').screenshot({ path: shot(`category-many-${scheme}.png`) });
    await openEdit(p.locator('[aria-label="編集: 少数"]'));
    ok(`${scheme} 編集中も横はみ出しなし`, await p.evaluate(() => document.documentElement.scrollWidth <= 360));
    await manage(p); await editCat(p, 'カテゴリ2');
    const ratios = await p.evaluate(() => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return [...document.querySelectorAll('#category-list form .option, .item .tag')].map((e) => { const s = getComputedStyle(e); const [a, b] = [lum(s.color), lum(s.backgroundColor)].sort((x, y) => y - x); return [e.dataset.color, (a + 0.05) / (b + 0.05)]; });
    });
    ok(`${scheme} 全色のコントラスト比 4.5 以上(最小 ${Math.min(...ratios.map((x) => x[1])).toFixed(2)})`, new Set(ratios.map((x) => x[0])).size === 9 && ratios.every((x) => x[1] >= 4.5));
    await p.context().close();
  }

  // 長いタイトルは、一覧の表示だけを1,000文字までにする (#8)
  {
    const u = 'https://example.com/', family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}', ga = '\u304B\u3099', host = `https://${'a'.repeat(2000)}.example/`;
    // [名前, タイトル, 一覧の表示, リンクの行き先]
    const long = [
      ['1,000文字', 'W'.repeat(1000), 'W'.repeat(1000), []],
      ['1,001文字', 'W'.repeat(1001), `${'W'.repeat(1000)}…`, []],
      ['サロゲートペア 600個', '\u{1F600}'.repeat(600), '\u{1F600}'.repeat(600), []],
      ['サロゲートペア 1,001個', `x${'\u{1F600}'.repeat(1000)}`, `x${'\u{1F600}'.repeat(999)}…`, []],
      ['つないだ絵文字 1,001個', family.repeat(1001), `${family.repeat(1000)}…`, []],
      ['結合文字 1,001個', ga.repeat(1001), `${ga.repeat(1000)}…`, []],
      ['長い URL だけ', u + 'p'.repeat(5000), `${u}${'p'.repeat(19)}…`, [u + 'p'.repeat(5000)]],
      ['境目をまたぎ、短い表示が収まる URL', `${'x'.repeat(900)} ${u}${'p'.repeat(200)} 後`, `${'x'.repeat(900)} ${u}${'p'.repeat(19)}……`, [u + 'p'.repeat(200)]],
      ['境目をまたぎ、収まらない URL', `${'x'.repeat(970)} ${u}${'p'.repeat(200)} 後`, `${'x'.repeat(970)} ${u}${'p'.repeat(9)}…`, []],
      ['境目より後ろの URL', `${'x'.repeat(1200)} ${u}`, `${'x'.repeat(1000)}…`, []],
      ['ホスト名が長すぎる URL', host, `${host.slice(0, 1000)}…`, []],
      ['結合文字が3万個付いた1文字', `e${'\u0301'.repeat(30000)}`, `e${'\u0301'.repeat(19999)}…`, []],
      ['サロゲートペアの結合文字が1.5万個付いた1文字', `e${'\u{E0100}'.repeat(15000)}`, `e${'\u{E0100}'.repeat(9999)}…`, []],
      ['2文字目に結合文字が3万個', `あe${'\u0301'.repeat(30000)}`, 'あ…', []],
    ];
    p = await open(); await seed(p, long.map(([, title], i) => item({ id: `n${i}`, title, createdAt: i + 1 })));
    const seen = await p.locator('.item').evaluateAll((x) => Object.fromEntries(x.map((n) => [n.dataset.id, { text: n.querySelector('.title').textContent, links: [...n.querySelectorAll('.title a')].map((a) => a.href), labels: [...n.querySelectorAll('.status, .reveal, .delete')].map((b) => b.getAttribute('aria-label')) }])));
    const kept = new Map((await data(p)).map((t) => [t.id, t.title]));
    long.forEach(([name, title, text, links], i) => {
      const got = seen[`n${i}`];
      ok(`長いタイトル: ${name} の表示とリンク`, got.text === text && got.links.join() === links.join(), JSON.stringify([got.text.length, got.text.slice(-60), got.links.map((l) => l.length)]));
      ok(`長いタイトル: ${name} の読み上げは1,000文字までで、データは全文`, got.labels.length === 3 && got.labels.every((l) => [...new Intl.Segmenter('ja').segment(l)].length <= 1020 && (title === text ? l.endsWith(title) : l.endsWith('…') || links.length > 0)) && kept.get(`n${i}`) === title, JSON.stringify(got.labels.map((l) => l.length)));
    });
    await p.context().close();

    // Intl.Segmenter がない環境でも起動し、サロゲートペアを壊さずに省く
    p = await open({}, () => { delete Intl.Segmenter; });
    const plainCut = [['W'.repeat(1001), `${'W'.repeat(1000)}…`], [`x${'\u{1F600}'.repeat(1000)}`, `x${'\u{1F600}'.repeat(999)}…`], ['\u{1F600}'.repeat(600), '\u{1F600}'.repeat(600)]];
    await seed(p, plainCut.map(([title], i) => item({ id: `s${i}`, title, createdAt: 9 - i })));
    ok('Intl.Segmenter がなくても起動し、長いタイトルを省いて表示する', await p.evaluate(() => Intl.Segmenter === undefined) && JSON.stringify(await titles(p)) === JSON.stringify(plainCut.map(([, text]) => text)), JSON.stringify((await titles(p)).map((t) => t.length)));
    await p.context().close();

    p = await open(); const huge = `${'W'.repeat(100000)}末尾`;
    // 入力欄は隠れたままなので、一覧の描画にかかる時間だけを測れる
    const ms = await p.evaluate((title) => {
      const at = performance.now(); document.querySelector('#add-title').value = title; document.querySelector('#add-form').requestSubmit();
      document.querySelector('#list').getBoundingClientRect(); return Math.round(performance.now() - at);
    }, huge);
    ok(`空白のない英字10万文字のタイトルを追加しても固まらない(${ms}ms)`, ms < 3000 && (await titles(p))[0] === `${'W'.repeat(1000)}…`);
    await p.reload(); await p.fill('#search', '末尾');
    ok('10万文字のタイトルも、開き直した後のデータは全文で、省いた部分も検索できる', (await data(p))[0].title === huge && await p.locator('.item').count() === 1);
    const [file] = await Promise.all([p.waitForEvent('download'), p.click('#export')]);
    ok('10万文字のタイトルも、JSON は全文', JSON.parse(fs.readFileSync(await file.path(), 'utf8')).todos[0].title === huge);
    const started = Date.now(); await openEdit(p.locator('.item .reveal')); const value = await p.inputValue('.edit input[type=text]');
    console.log(`INFO 10万文字の編集フォームを開く: ${Date.now() - started}ms`);
    ok('10万文字のタイトルも、編集フォームは全文', value === huge);
    await p.context().close();
  }

  // 見た目
  for (const [w, scheme] of [[360, 'light'], [360, 'dark'], [1000, 'light'], [1000, 'dark']]) {
    p = await open({ viewport: { width: w, height: 1000 }, colorScheme: scheme });
    const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
    await seed(p, [
      item({ id: '1', title: '請求書を送る', due: day(-2), priority: 'high', createdAt: 5, memo: '経理あて。\n控えも保存する。' }),
      item({ id: '2', title: '歯医者を予約する', due: day(0), createdAt: 4 }),
      item({ id: '3', title: 'https://example.com/' + 'long'.repeat(40), due: day(9), priority: 'low', createdAt: 3 }),
      item({ id: '4', title: '牛乳を買う', done: true, createdAt: 2 }),
      item({ id: '5', title: '長い名前の削除対象'.repeat(8), createdAt: 1 })]);
    await p.locator('[aria-label^="削除: 長い名前"]').click();
    ok(`${w}px ${scheme} 横はみ出しなし`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.evaluate(() => scrollTo(0, 0));
    await p.screenshot({ path: shot(`category-view-${w}-${scheme}.png`) });
    await p.context().close();
  }
  ok('コンソールエラーなし', errors.length === 0, errors.join('\n'));
  ok('外部通信なし', requests.length === 0, requests.join());
});
