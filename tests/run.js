// 確認をまとめて実行する。使い方は README.md
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { group, annotate, summarize } = require('./lib/actions');

const CASES = fs.readdirSync(path.join(__dirname, 'cases')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).sort();
const VARIANTS = { 'update-from-old': [['--from', '1.0'], ['--from', '1.1.0'], ['--from', '1.2.0'], ['--from', '1.2.1'], ['--from', '1.3.0'], ['--from', '1.4.0'], ['--from', '1.5.0'], ['--from', '1.5.1'], ['--from', '1.5.2'], ['--from', '1.5.3'], ['--from', '1.6.0'], ['--from', '1.6.1'], ['--from', '1.8.0'], ['--from', '1.9.0'], ['--from', '1.10.0'], ['--from', '1.11.0']] };   // 引数を変えて複数回実行するもの
const TIME_LIMIT = 20 * 60 * 1000;

// 確認する内容の説明。各ファイルの先頭のコメントの最初の文を使う
const about = (name) => {
  const lines = fs.readFileSync(path.join(__dirname, 'cases', `${name}.js`), 'utf8').split(/\r?\n/);
  const end = lines.findIndex((l) => !l.startsWith('//'));
  return lines.slice(0, end).map((l) => l.slice(2).trim()).join('').split('。')[0];
};

const USAGE = `使い方: node run.js [名前 ...] [--http] [--jobs 数] [--verbose] [--list] [--shard 番号/組数]\n名前: ${CASES.join(' ')}`;
const options = { http: false, verbose: false, jobs: 4, list: false, shard: null };
const names = [];
const argv = process.argv.slice(2);
while (argv.length) {
  const arg = argv.shift();
  if (arg === '--http' || arg === '--verbose') options[arg.slice(2)] = true;
  else if (arg === '--jobs' && /^[1-9]\d*$/.test(argv[0] ?? '')) options.jobs = Number(argv.shift());
  else if (arg === '--shard' && /^[1-9]\d*\/[1-9]\d*$/.test(argv[0] ?? '') && Number(argv[0].split('/')[0]) <= Number(argv[0].split('/')[1])) options.shard = argv.shift().split('/').map(Number);
  else if (arg === '--list') options.list = true;
  else if (arg === '--help') { console.log(USAGE); process.exit(0); }
  else if (CASES.includes(arg)) names.push(arg);
  else { console.error(`分からない指定です: ${arg}\n${USAGE}`); process.exit(2); }
}

let queue = (names.length ? [...new Set(names)] : CASES).flatMap((name) => (VARIANTS[name] ?? [[]]).map((args) => ({ name, args })));
if (options.shard) {
  // 重い VARIANTS を先に並べ、順に配って各組に散らす
  const [index, count] = options.shard;
  queue = [...queue.filter((c) => VARIANTS[c.name]), ...queue.filter((c) => !VARIANTS[c.name])].filter((_, i) => i % count === index - 1);
  // 実行0本の組が成功扱いになると、CI でテストの漏れに気づけない
  if (!queue.length) { console.error(`--shard ${index}/${count} に入るテストがありません。`); process.exit(2); }
}
if (options.list) {
  console.log(options.shard ? queue.map(({ name, args }) => [name, ...args].join(' ')).join('\n') : CASES.join('\n'));
  process.exit(0);
}

const { ONLY, ...childEnv } = process.env;   // 節を絞る ONLY の消し忘れで、一部だけの実行を全件の成功と見せない
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-tests-'));
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
const running = new Set();
let interrupted = 0;
let unusable = false;             // 環境か指定に問題があり、続けても同じ理由で止まる
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
  process.on(signal, () => {
    interrupted = code;
    for (const child of running) stop(child);
  });
}

// まず後始末の機会を与え、終わらなければ強制的に止める
function stop(child) {
  child.kill('SIGTERM');
  setTimeout(() => child.kill('SIGKILL'), 10000).unref();
}

function runCase({ name, args }, index) {
  const label = [name, ...args].join(' ');
  const resultFile = path.join(work, `result-${index}.json`);
  const startedAt = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, 'cases', `${name}.js`), ...args, ...(options.http ? ['--http'] : [])], {
      env: { ...childEnv, TODO_TEST_RESULT: resultFile, TMPDIR: work, TMP: work, TEMP: work },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    running.add(child);
    const output = [];
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => output.push(d));
    let late = false;
    const timer = setTimeout(() => { late = true; stop(child); }, TIME_LIMIT);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      running.delete(child);
      const text = Buffer.concat(output).toString();
      let result = null;
      try { result = JSON.parse(fs.readFileSync(resultFile, 'utf8')); } catch { /* 途中で終わった */ }
      if (!result && code === 2) {
        if (!unusable) console.error(text.trimEnd());
        unusable = true;
        for (const other of running) stop(other);
      }
      if (unusable || interrupted) { resolve(null); return; }
      // 結果を書いた後の異常終了(シグナルでは code が null)も見逃さない
      const expected = !result ? null : result.crashed ? 2 : result.failed.length ? 1 : 0;
      const mismatch = result !== null && code !== expected;
      const broken = late ? `${TIME_LIMIT / 60000}分以内に終わらない` : !result ? `結果を残さず終了(終了コード ${code})` : mismatch ? `結果と終了コードが合わない(終了コード ${code ?? signal}、結果からは ${expected})` : result.crashed ? '途中で停止' : '';
      const { passed, failed, known, fixed } = result ?? { passed: 0, failed: [], known: [], fixed: [] };
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      const bad = failed.length > 0 || broken !== '';
      console.log(`${bad ? 'FAIL' : 'OK  '} ${label}: 成功 ${passed} / 失敗 ${failed.length} / 既知の失敗 ${known.length}${broken && ` / ${broken}`}(${seconds}秒)`);
      console.log(`     内容: ${about(name)}`);
      const details = [];
      if (options.verbose || !result || mismatch) details.push(...text.trimEnd().split('\n'));
      else if (bad || known.length) {
        // 失敗した項目と、その下の字下げされた詳細だけを出す
        let show = false;
        for (const line of text.split('\n')) {
          if (!/^\s/.test(line)) show = /^(FAIL|既知)/.test(line);
          if (show && line) details.push(line);
        }
      }
      for (const line of details) console.log(`     ${line}`);
      if (!options.verbose && result && !mismatch) group(`${label} の確認項目`, text);
      const outcome = { label, about: about(name), passed, failed: failed.length, known, fixed, broken, seconds, details: details.join('\n') };
      if (bad) annotate(outcome);
      resolve(outcome);
    });
  });
}

(async () => {
  const total = queue.length;
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(options.jobs, total) }, async () => {
    while (next < total && !interrupted && !unusable) {
      const index = next++;
      results.push(await runCase(queue[index], index));
    }
  }));
  if (interrupted) {
    console.log('中断しました。');
    process.exitCode = interrupted;
    return;
  }
  if (unusable) {
    process.exitCode = 2;
    return;
  }
  const sum = (key) => results.reduce((n, r) => n + r[key], 0);
  const known = results.flatMap((r) => r.known), fixed = results.flatMap((r) => r.fixed), broken = results.filter((r) => r.broken);
  console.log(`\n${options.http ? 'http' : 'file://'} 合計: 成功 ${sum('passed')} / 失敗 ${sum('failed')} / 既知の失敗 ${known.length}${broken.length ? ` / 最後まで実行できなかったもの ${broken.length}` : ''}`);
  for (const name of known) console.log(`既知の失敗: ${name}`);
  for (const name of fixed) console.log(`既知の失敗が直っています。lib/support.js の KNOWN から外し、Issue を閉じてください: ${name}`);
  summarize({ shard: options.shard, results, known, fixed });
  process.exitCode = sum('failed') || broken.length ? 1 : 0;
})();
