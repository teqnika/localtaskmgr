  // ---- サーバーとの同期(Cloudflare Workers 版だけ) ----
  // build.js が index.html の「新しい版の確認」の代わりに差し込む。この HTML ファイルだけで使う版には入らない。
  // ブラウザ内の保存はそのまま使い、同じ内容をサーバーにも置く。統合はタブどうしと同じ merge() で、画面の側だけが行う。
  // サーバーは内容と、書き込みのたびに変わる番号 rev を持つ。読んだ後にほかの端末が書いていたら断られるので、読み直してから送る

  const SYNC_DELAY = 500;         // 続けて変更する間は、まとめて送る
  // 接続を張り続けると、Durable Objects の無料枠(1日の実行時間)をほかの Worker と取り合うため、間隔を空けて確かめる
  const SYNC_INTERVAL = 15000;
  const SYNC_TIMEOUT = 30000;
  let serverRev = null;           // 最後に読み書きしたときの番号。まだ読んでいなければ null
  let serverDoc = EMPTY;          // そのときのサーバーの内容
  let syncTimer = 0;
  let syncing = false;
  let syncAgain = false;
  let syncStopped = false;        // 再読み込みするまで続けられない
  let syncProblem = '';           // 最後の同期の失敗。SYNC_PROBLEMS のキー

  // 設定、下書き、更新の記録は端末ごとに持ち、送らない(JSON の書き出しと同じ範囲)
  const shared = (d) => ({ ...d, cells: new Map([...d.cells].filter(([key]) => inBackup(key))) });
  const unsent = () => serverRev === null || !covered(shared(doc), serverDoc);

  const SYNC_PROBLEMS = {
    signin: 'サインインの期限が切れたため、サーバーに保存できません。変更はこのブラウザに保存しています。再読み込みして、サインインし直してください。',
    user_changed: '別の人としてサインインし直したため、同期を止めました。再読み込みしてください。',
    updated: 'アプリが更新されたため、同期を止めました。変更はこのブラウザに保存しています。再読み込みしてください。',
    broken: 'サーバーのデータを読み取れないため、同期を止めました。サーバーのデータは変更していません。JSON に書き出してから、再読み込みしてください。',
    too_large: 'データが大きすぎるため、サーバーに保存できません。変更はこのブラウザにだけ保存しています。JSON に書き出してから、不要な TODO を減らしてください。',
    quota: 'Cloudflare の利用枠を超えたか、保存先がいっぱいのため、サーバーに保存できません。変更はこのブラウザに保存しています。',
    offline: 'サーバーにつながらないため、変更はこのブラウザにだけ保存しています。つながると、自動で送ります。',
  };
  const NEEDS_RELOAD = ['signin', 'user_changed', 'updated', 'broken'];

  function showSync(code) {
    const text = code ? SYNC_PROBLEMS[code] : unsent() ? 'サーバーに保存しています。' : 'サーバーに保存済みです。';
    if ($('sync-status').textContent !== text) $('sync-status').textContent = text;
    // つながらないだけで、送る変更がなければ、画面下の通知までは出さない
    const quiet = !code || (code === 'offline' && serverRev !== null && !unsent());
    setNotice('sync', quiet ? '' : text, NEEDS_RELOAD.includes(code) ? {
      className: 'notice',
      label: '再読み込み',
      run: () => location.reload(),
    } : undefined);
  }

  // 失敗は { code } を投げる
  async function callServer(method, query, body) {
    let res;
    let data;
    try {
      res = await fetch(`/api/doc?${new URLSearchParams(query)}`, {
        method,
        body,
        cache: 'no-store',
        // サインインの期限が切れると、サインイン画面に転送される。追わずに見分ける
        redirect: 'manual',
        // 独自のヘッダがあると、別のサイトのページからは送れない
        headers: { 'T4sk-Auth-User': encodeURIComponent(SERVER_USER), 'T4sk-Build': SERVER_BUILD },
        signal: AbortSignal.timeout(SYNC_TIMEOUT),
        // 閉じる直前の変更も届くようにする。ブラウザの上限(64KB)を超えるときは、次に開いたときに送る
        keepalive: body !== undefined && body.length < 20000,
      });
      data = await res.text();
    } catch {
      throw { code: 'offline' };
    }
    if (res.type === 'opaqueredirect' || res.status === 401) throw { code: 'signin' };
    if (res.ok && res.headers.has('T4sk-Rev')) return { rev: res.headers.get('T4sk-Rev'), text: data, same: res.status === 204 };
    let code;
    try { code = JSON.parse(data)?.code; } catch { /* Cloudflare 自身のエラー画面など */ }
    throw { code: code === 'conflict' || Object.hasOwn(SYNC_PROBLEMS, code) ? code : res.status === 403 ? 'signin' : 'offline' };
  }

  // サーバーの内容を取り込む。削除より後に別の端末でした変更は、どちらの端末の削除でも、消さずに残す
  function absorbServer(other) {
    readLocal();
    const before = doc;
    doc = revive(doc, other.gone);
    if (!absorb(revive(other, doc.gone)) && doc === before) return;
    save();
    render();
  }

  async function pullServer() {
    const { rev, text, same } = await callServer('GET', serverRev === null ? {} : { rev: serverRev });
    if (same) return;
    let incoming = EMPTY;
    if (text) {
      const { doc: stored, problems } = parseDoc(text);
      // 読み取れた分だけを送り返すと、読めなかった分がサーバーから消えるため、送らずに止める
      if (problems.length) throw { code: 'broken' };
      incoming = stored;
    }
    serverRev = rev;
    serverDoc = incoming;
    absorbServer(incoming);
  }

  async function sync(pull = true) {
    clearTimeout(syncTimer);
    if (!ready || syncStopped) return;
    if (syncing) {
      syncAgain = true;
      return;
    }
    syncing = true;
    let problem = '';
    showSync(syncProblem);
    try {
      if (pull || serverRev === null) await pullServer();
      while (unsent()) {
        const target = shared(doc);
        try {
          const { rev } = await callServer('PUT', { base: serverRev }, docText(target));
          serverRev = rev;
          serverDoc = target;
        } catch (e) {
          if (e.code !== 'conflict') throw e;
          await pullServer();
        }
      }
    } catch (e) {
      if (!e.code) throw e;
      problem = e.code;
      // 期限切れは、別のタブでサインインし直せば直るため、止めずに確かめ続ける
      syncStopped = NEEDS_RELOAD.includes(problem) && problem !== 'signin';
    } finally {
      syncing = false;
    }
    syncProblem = problem;
    showSync(problem);
    if ($('message').textContent === SYNC_LOADING) say('');
    const again = syncAgain && !problem;
    syncAgain = false;
    planSync(again ? 0 : SYNC_INTERVAL);
  }

  // 見えていないタブは、次に見えるまで確かめない
  function planSync(delay) {
    clearTimeout(syncTimer);
    if (!syncStopped && (delay < SYNC_INTERVAL || !document.hidden)) syncTimer = setTimeout(sync, delay, delay >= SYNC_INTERVAL);
  }

  // save() から呼ばれる
  function scheduleSync() {
    if (!ready || syncStopped) return;
    if (syncing) syncAgain = true;
    else planSync(SYNC_DELAY);
  }

  const SYNC_LOADING = 'サーバーから読み込んでいます。';
  function startSync() {
    $('sync-user').textContent = `${SERVER_USER} としてサインインしています。`;
    if (!todos.length) say(SYNC_LOADING);
    // このファイルの上にある visibilitychange の処理が先に動き、入力途中の内容を確定させている
    document.addEventListener('visibilitychange', () => { if (!document.hidden || unsent()) sync(!document.hidden); });
    window.addEventListener('online', () => sync());
    sync();
  }
