// Workers 版を手元で動かす。wrangler があれば、Cloudflare と同じ実行環境(workerd)を使う。
// なければ、必要な機能だけを Node.js で代わりに用意する(確認できる範囲は狭い)。CI では wrangler を必須にする
const { execFileSync, spawn } = require('child_process');
const fs = require('fs'), http = require('http'), path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..', '..');
const ENTRY = path.join(__dirname, 'worker-entry.js');
const WRANGLER = path.join(__dirname, '..', 'node_modules', '.bin', 'wrangler');
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' };

async function withWrangler(dir) {
  // 公開するときと同じ手順でまとめてから動かす。公開はしない
  const out = path.join(dir, 'out');
  execFileSync(WRANGLER, ['deploy', path.relative(ROOT, ENTRY), '--dry-run', '--outdir', out], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], env });
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  delete config.build;
  fs.writeFileSync(path.join(out, 'wrangler.json'), JSON.stringify({ ...config, main: 'worker-entry.js' }));
  for (let i = 0; i < 5; i++) {
    const port = 20000 + Math.floor(Math.random() * 10000), url = `http://127.0.0.1:${port}/`;
    const dev = spawn(WRANGLER, ['dev', '--config', path.join(out, 'wrangler.json'), '--no-bundle', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0',
      '--persist-to', path.join(dir, 'data'), '--show-interactive-dev-session=false', '--log-level', 'warn'], { cwd: out, stdio: ['ignore', 'pipe', 'pipe'], env });
    let output = '', exited = false;
    for (const s of [dev.stdout, dev.stderr]) s.setEncoding('utf8').on('data', (text) => { output += text; });
    const end = new Promise((done) => dev.on('exit', () => { exited = true; done(); }));
    const stop = () => { dev.kill('SIGTERM'); return end; };
    const busy = () => output.includes('Address already in use');
    const limit = Date.now() + 60000;
    while (!exited && !busy() && Date.now() < limit) {
      // サインインしていなければ 403 が返る
      if (await fetch(url, { signal: AbortSignal.timeout(5000) }).then((r) => r.status === 403, () => false)) return { url, stop };
      await new Promise((done) => setTimeout(done, 100));
    }
    const reason = busy();
    if (!exited) await stop();
    if (!reason) throw new Error(`wrangler を起動できません\n${output}`);
  }
  throw new Error('空いているポートが見つかりません');
}

async function withNode() {
  const { registerHooks } = require('module');
  const { DatabaseSync } = require('node:sqlite');
  execFileSync(process.execPath, [path.join(ROOT, 'worker', 'build.js')]);
  const base = 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }';
  registerHooks({
    resolve: (name, context, next) => (name === 'cloudflare:workers' ? { url: `data:text/javascript,${encodeURIComponent(base)}`, format: 'module', shortCircuit: true } : next(name, context)),
  });
  const { default: worker, Doc } = await import(pathToFileURL(ENTRY).href);
  const objects = new Map();
  const storage = () => {
    const db = new DatabaseSync(':memory:');
    return {
      sql: { exec: (q, ...v) => { const rows = db.prepare(q).all(...v.map((x) => (x instanceof ArrayBuffer ? new Uint8Array(x) : x))); return { toArray: () => rows }; } },
      transactionSync(f) {
        db.exec('BEGIN');
        try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
      },
    };
  };
  const DOCS = {
    idFromName: (name) => name,
    get(name) {
      if (!objects.has(name)) objects.set(name, new Doc({ storage: storage() }, {}));
      return objects.get(name);
    },
  };
  const server = http.createServer(async (q, res) => {
    const body = ['GET', 'HEAD'].includes(q.method) ? undefined : q;
    const r = await worker.fetch(new Request(`http://${q.headers.host}${q.url}`, { method: q.method, headers: q.headers, body, duplex: 'half' }), { DOCS });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}/`, stop: () => { server.closeAllConnections(); server.close(); } };
}

async function startWorker(dir) {
  if (fs.existsSync(WRANGLER)) return { ...await withWrangler(dir), real: true };
  if (process.env.CI) throw new Error('wrangler がありません');
  console.log('wrangler がないため、Node.js で代わりに動かします');
  return { ...await withNode(), real: false };
}

module.exports = { startWorker };
