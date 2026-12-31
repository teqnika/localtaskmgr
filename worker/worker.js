// t4sk の Cloudflare Workers 版。TODO は Durable Object の SQLite に保存する。
// サインインは Cloudflare Access に任せ、メールアドレスごとに別の Durable Object に分ける。Access を通っていないアクセスはすべて断る。
// 統合は画面の側が行う(client.js)。サーバーは、読んだ後に変わっていない場合だけ書き換える。
import { DurableObject } from 'cloudflare:workers';
import page from './page.gen.js';

const LIMIT = 16 * 2 ** 20;       // 1人分の上限。メモリの上限(128 MB)に収める
const PART = 2 ** 20;             // SQLite の1行の大きさに上限があるため、分けて保存する
const HEAD = {
  // no-transform: Cloudflare の機能に HTML を書き換えさせない(書き換えると CSP のハッシュと合わなくなる)
  'Cache-Control': 'no-store, no-transform', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
};

const fail = (status, code) => Object.assign(new Error(code), { status, code });
const problem = (status, code) => new Response(JSON.stringify({ code }), { status, headers: { ...HEAD, 'Content-Type': 'application/json' } });
const stored = (status, rev, body) => new Response(body, { status, headers: { ...HEAD, 'Content-Type': 'application/json', 'T4sk-Rev': rev } });

async function failed(req, e) {
  // 読まずに断った送信は、読み捨ててから返事をする。残したまま返すと、中継する側がエラーを記録する
  if (req.body && !req.bodyUsed) await req.body.pipeTo(new WritableStream()).catch(() => {});
  if (e.status) return problem(e.status, e.code);
  console.error('t4sk:', e);
  return /SQLITE_FULL|limit/i.test(e.message) ? problem(507, 'quota') : problem(500, 'unavailable');
}

async function read(req) {
  if (Number(req.headers.get('content-length')) > LIMIT) throw fail(413, 'too_large');
  const parts = [];
  let size = 0;
  for await (const part of req.body ?? []) {
    size += part.length;
    if (size > LIMIT) throw fail(413, 'too_large');
    parts.push(part);
  }
  const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
  let v;
  try { v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw fail(400, 'invalid'); }
  if (v?.version !== 1 || !Number.isSafeInteger(v.clock) || !Array.isArray(v.todos) || !Array.isArray(v.categories)) throw fail(400, 'invalid');
  return bytes;
}

export class Doc extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS parts(n INTEGER PRIMARY KEY, data BLOB NOT NULL) STRICT');
    this.sql.exec('CREATE TABLE IF NOT EXISTS head(id INTEGER PRIMARY KEY, rev TEXT NOT NULL) STRICT');
  }

  // 書き込みのたびに変わる番号。連番だと、Worker を作り直した後に前の番号と重なるため、乱数にする。まだ何もなければ ''
  rev() {
    return this.sql.exec('SELECT rev FROM head').toArray()[0]?.rev ?? '';
  }

  async fetch(req) {
    try {
      const { searchParams } = new URL(req.url);
      if (req.method === 'GET') {
        const rev = this.rev();
        if (searchParams.get('rev') === rev) return stored(204, rev, null);
        return stored(200, rev, new Blob(this.sql.exec('SELECT data FROM parts ORDER BY n').toArray().map((r) => r.data)));
      }
      const bytes = await read(req);
      const next = crypto.randomUUID();
      this.ctx.storage.transactionSync(() => {
        if (searchParams.get('base') !== this.rev()) throw fail(409, 'conflict');
        let n = 0;
        for (let at = 0; at < bytes.length; at += PART) {
          this.sql.exec('INSERT OR REPLACE INTO parts VALUES(?, ?)', n++, bytes.slice(at, at + PART).buffer);
        }
        this.sql.exec('DELETE FROM parts WHERE n >= ?', n);
        this.sql.exec('INSERT OR REPLACE INTO head VALUES(0, ?)', next);
      });
      return stored(200, next, '{}');
    } catch (e) {
      return failed(req, e);
    }
  }
}

const SETUP = `<!DOCTYPE html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>t4sk</title>
<h1>t4sk</h1><p>サインインした人を確認できないため、使えません。</p>
<p>Cloudflare Access で、この Worker を使える人を制限してください。手順は <a href="https://github.com/teqnika/t4sk#cloudflare-workers-版" rel="noreferrer">README</a> にあります。</p>`;
const html = (status, body, csp) => new Response(body, { status, headers: { ...HEAD, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp } });
const escape = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function handle(req, env, access) {
  const { pathname } = new URL(req.url);
  const isPage = req.method === 'GET' && pathname === '/';
  const isApi = pathname === '/api/doc' && ['GET', 'PUT'].includes(req.method);
  if (!isPage && !isApi) throw fail(404, 'not_found');
  // サービストークンなど、人を特定できないときも断る
  const user = String((await access?.getIdentity())?.email ?? '').trim().toLowerCase();
  if (isPage) {
    if (!user) return html(403, SETUP, "default-src 'none'; frame-ancestors 'none'");
    return html(200, page.html.replace('<meta name="t4sk-user" content="">', () => `<meta name="t4sk-user" content="${escape(user)}">`), page.csp);
  }
  if (!user) throw fail(403, 'signin');
  // 画面を開いた後に別の人としてサインインし直していたら、その人のデータに書き込まない
  if (req.headers.get('T4sk-Auth-User') !== encodeURIComponent(user)) throw fail(409, 'user_changed');
  // 開いたままの古い画面は、新しい画面が足した項目を知らずに消すおそれがある
  if (req.headers.get('T4sk-Build') !== page.build) throw fail(409, 'updated');
  return env.DOCS.get(env.DOCS.idFromName(`user:${user}`)).fetch(req);
}

export default {
  fetch: (req, env, ctx) => handle(req, env, ctx.access).catch((e) => failed(req, e)),
};
