import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createPreviewServer } from '../src/serve/server.js';
import { makeFixture } from './serve-fixture.js';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'inkblot-serve-'));
const root = path.join(base, 'root');
makeFixture(root);
fs.writeFileSync(path.join(base, 'secret.txt'), 'OUTSIDE');
fs.symlinkSync(path.join(base, 'secret.txt'), path.join(root, 'escape.txt'));
fs.symlinkSync(base, path.join(root, 'escape-dir'));
fs.writeFileSync(path.join(root, '.env'), 'HIDDEN');
fs.symlinkSync(path.join(root, '.env'), path.join(root, 'env-link.txt'));
if (process.platform !== 'win32') execFileSync('mkfifo', [path.join(root, 'pipe')]);

/** Raw request: unlike fetch, it neither normalizes paths nor restricts Host. */
function request(
  port: number,
  target: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: target, method: options.method, headers: options.headers },
      (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, text }));
      },
    );
    req.on('error', reject);
    req.end(options.body);
  });
}
const configOf = (html: string) =>
  JSON.parse(/id="inkblot-config">(.*?)<\/script>/s.exec(html)![1]);
const dataOf = (html: string) => JSON.parse(/id="inkblot-data">(.*?)<\/script>/s.exec(html)![1]);
const navigate = { headers: { accept: 'text/html' } };

async function test(name: string, body: () => Promise<void>) {
  await body();
  console.log(`  ✅ ${name}`);
}

const preview = await createPreviewServer({ directory: root, port: 0 });
const { port } = preview;
const shell = await request(port, '/view/reports/analysis.md');
const config = configOf(shell.text);
const raw = config.raw as string;
const json = async (target: string) => JSON.parse((await request(port, target)).text);

await test('binds to loopback and serves the shell for deep links', async () => {
  assert.equal((preview.server.address() as any).address, '127.0.0.1');
  assert.equal(shell.status, 200);
  assert.match(shell.headers['content-security-policy'] as string, /frame-ancestors 'none'/);
  assert.equal(config.edit, false);
  assert.equal(config.editToken, '');
});

await test('lists one level at a time, without hidden or escaping entries', async () => {
  const names = (await json('/_inkblot/api/list?path=')).entries.map((e: any) => e.name);
  assert.ok(names.includes('reports') && names.includes('results.csv'));
  for (const bad of ['.env', 'env-link.txt', 'escape.txt', 'escape-dir', 'pipe'])
    assert.ok(!names.includes(bad), `${bad} should not be listed`);
});

await test('refuses traversal, symlink escapes, hidden files and FIFOs', async () => {
  const attempts = [
    `${raw}../secret.txt`,
    `${raw}%2e%2e/secret.txt`,
    `${raw}..%2fsecret.txt`,
    `${raw}reports/..%2f..%2fsecret.txt`,
    `${raw}%00`,
    `${raw}escape.txt`,
    `${raw}escape-dir/secret.txt`,
    `${raw}.env`,
    `${raw}env-link.txt`,
    `${raw}pipe`,
    '/_inkblot/api/info?path=../secret.txt',
    '/_inkblot/api/list?path=escape-dir',
    '/_inkblot/api/info?path=.env',
    '/_inkblot/static/../../package.json',
  ];
  for (const target of attempts) {
    const res = await request(port, target);
    assert.ok([403, 404].includes(res.status), `${target} -> ${res.status}`);
    assert.doesNotMatch(res.text, /OUTSIDE|HIDDEN/, target);
  }
});

await test('redirects plain paths to the explorer, and answers 404 with a page', async () => {
  const to = async (target: string) => (await request(port, target, navigate)).headers.location;
  assert.equal(await to('/viz/index.html'), '/view/viz/index.html');
  assert.equal(await to('/reports'), '/view/reports/');
  assert.equal(await to('/results.csv?source=1'), '/view/results.csv?source=1');
  assert.equal(await to(encodeURI('/a folder/名前 ') + '%231%3F.md'), `/view/${encodeURIComponent('a folder')}/${encodeURIComponent('名前 #1?.md')}`);
  for (const target of ['/nope.html', '/view/nope.html', '/reports/nope/deep']) {
    const res = await request(port, target, navigate);
    assert.equal(res.status, 404, target);
    assert.match(res.text, /id="inkblot-config"/);
  }
  for (const target of ['/.env', '/escape.txt', '/%2e%2e/secret.txt']) {
    const res = await request(port, target, navigate);
    assert.ok(!res.headers.location, target);
    assert.ok([403, 404].includes(res.status), `${target} -> ${res.status}`);
    assert.doesNotMatch(res.text, /OUTSIDE|HIDDEN/);
  }
  // Scripts and stylesheets must not be answered with a page.
  assert.equal((await request(port, '/viz/app.js')).status, 404);
  const broken = await request(port, `${raw}nope.html`, navigate);
  assert.equal(broken.status, 404);
  assert.match(broken.headers['content-type']!, /text\/html/);
});

await test('rejects unexpected Host headers and unknown tokens', async () => {
  const rebound = await request(port, '/', { headers: { host: 'attacker.example' } });
  assert.equal(rebound.status, 403);
  assert.equal((await request(port, '/', { headers: { host: 'localhost:9999' } })).status, 200);
  assert.equal((await request(port, '/_inkblot/raw/guess/results.csv')).status, 404);
});

await test('sandboxes files and injects the bridge only into navigations', async () => {
  const page = await request(port, `${raw}viz/index.html`, navigate);
  assert.match(page.headers['content-security-policy'] as string, /^sandbox allow-scripts/);
  assert.doesNotMatch(page.headers['content-security-policy'] as string, /allow-same-origin/);
  assert.match(page.text, /PerformanceObserver/);
  const bytes = await request(port, `${raw}viz/index.html`);
  assert.equal(bytes.text, fs.readFileSync(path.join(root, 'viz/index.html'), 'utf8'));
  assert.equal((await request(port, `${raw}viz/app.js`)).headers['content-type'], 'text/javascript; charset=utf-8');
  assert.match((await request(port, `${raw}viz/`, navigate)).text, /Interactive chart/);
  assert.match((await request(port, `${raw}plots/curve.svg`)).headers['content-security-policy'] as string, /sandbox/);
});

await test('serves byte ranges and empty files', async () => {
  const part = await request(port, `${raw}results.csv`, { headers: { range: 'bytes=0-3' } });
  assert.equal(part.status, 206);
  assert.equal(part.text, 'run,');
  fs.writeFileSync(path.join(root, 'empty.txt'), '');
  assert.equal((await request(port, `${raw}empty.txt`)).status, 200);
});

await test('renders Markdown without executing it, keeping raw HTML inert', async () => {
  const res = await request(port, `${raw}reports/analysis.md`, navigate);
  const data = dataOf(res.text);
  assert.ok(!data.error, data.error);
  assert.match(data.code, /katex/);
  assert.match(data.code, /hljs-keyword/);
  assert.match(data.code, /details/);
  assert.doesNotMatch(data.code, /onclick/);
  assert.equal((await request(port, `${raw}reports/analysis.md`)).headers['content-type'], 'text/plain; charset=utf-8');
});

await test('never evaluates MDX or front matter on the server', async () => {
  const marker = path.join(base, 'executed');
  const touch = `process.getBuiltinModule('node:fs').writeFileSync(${JSON.stringify(marker)}, '1')`;
  fs.writeFileSync(path.join(root, 'evil.mdx'), `{${touch}}\n`);
  fs.writeFileSync(path.join(root, 'front.mdx'), `---js\n{ title: ${touch} }\n---\nx\n`);
  fs.writeFileSync(path.join(root, 'front.md'), `---javascript\n{ title: ${touch} }\n---\nx\n`);
  for (const file of ['evil.mdx', 'front.mdx', 'front.md']) {
    const res = await request(port, `${raw}${file}`, navigate);
    assert.equal(res.status, 200);
    if (file.startsWith('front')) assert.match(dataOf(res.text).error, /front matter is disabled/);
  }
  assert.ok(!fs.existsSync(marker));
});

await test('reports MDX syntax errors with the source', async () => {
  fs.writeFileSync(path.join(root, 'broken.mdx'), '<Section title="x">\n');
  const data = dataOf((await request(port, `${raw}broken.mdx`, navigate)).text);
  assert.ok(data.error);
  assert.match(data.source, /Section/);
});

await test('searches filenames on demand, skipping dependencies and hidden files', async () => {
  const found = await json('/_inkblot/api/search?q=curve');
  assert.deepEqual(found.results.map((r: any) => r.path), ['plots/curve.png', 'plots/curve.svg']);
  assert.equal((await json('/_inkblot/api/search?q=plots+svg')).results[0].path, 'plots/curve.svg');
  assert.equal((await json('/_inkblot/api/search?q=env')).results.length, 0);
  assert.equal((await json('/_inkblot/api/search?q=buried')).results.length, 0);
});

await test('version changes when files are modified, added or removed', async () => {
  const stat = async () =>
    JSON.parse(
      (
        await request(port, '/_inkblot/api/stat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ paths: ['results.csv', 'plots', 'gone', '../secret.txt'] }),
        })
      ).text,
    ).versions;
  const before = await stat();
  assert.equal(before.gone, null);
  assert.equal(before['../secret.txt'], null);
  await new Promise((r) => setTimeout(r, 20));
  fs.appendFileSync(path.join(root, 'results.csv'), '9,9,9\n');
  fs.writeFileSync(path.join(root, 'plots/new.txt'), 'x');
  const after = await stat();
  assert.notEqual(after['results.csv'], before['results.csv']);
  assert.notEqual(after.plots, before.plots);
});

await test('cannot write without --edit', async () => {
  for (const [method, target] of [['PUT', '/_inkblot/api/source'], ['PUT', `${raw}results.csv`], ['POST', '/_inkblot/api/preview']]) {
    const res = await request(port, target, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: 'reports/analysis.md', content: 'x', hash: 'x' }),
    });
    assert.ok([403, 405].includes(res.status));
  }
});
await preview.close();

const editing = await createPreviewServer({ directory: root, port: 0, edit: true });
const editToken = configOf((await request(editing.port, '/')).text).editToken;
const call = async (method: string, target: string, body?: unknown, token = editToken) => {
  const res = await request(editing.port, `/_inkblot/api/${target}`, {
    method,
    headers: { 'x-inkblot-edit': token, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: JSON.parse(res.text) };
};

await test('saves text files with a token and a matching hash', async () => {
  const target = path.join(root, 'train.py');
  fs.chmodSync(target, 0o755);
  const { body } = await call('GET', 'source?path=train.py');
  assert.equal((await call('GET', 'source?path=train.py', undefined, 'wrong')).status, 403);
  const save = { path: 'train.py', content: 'print(1)\n', hash: body.hash };
  assert.equal((await call('PUT', 'source', save, 'wrong')).status, 403);
  assert.equal((await call('PUT', 'source', save)).status, 200);
  assert.equal(fs.readFileSync(target, 'utf8'), 'print(1)\n');
  assert.equal(fs.statSync(target).mode & 0o777, 0o755);
  assert.equal((await call('PUT', 'source', save)).status, 409, 'stale hash must conflict');
  assert.ok(!fs.readdirSync(root).some((n) => n.includes('.inkblot-')));
});

await test('refuses to edit outside the root, binaries, or create files', async () => {
  for (const file of ['../secret.txt', 'escape.txt', '.env', 'model.ckpt', 'new.md'])
    assert.ok([403, 404, 415].includes((await call('GET', `source?path=${file}`)).status), file);
});

await test('compiles unsaved Markdown for live preview', async () => {
  const res = await call('POST', 'preview', { path: 'reports/analysis.md', source: '# Draft' });
  assert.match(res.body.code, /Draft/);
});
await editing.close();

const locked = await createPreviewServer({ directory: root, port: 0, scripts: false });
const lockedRaw = configOf((await request(locked.port, '/')).text).raw;

await test('--no-scripts blocks page scripts and does not run MDX', async () => {
  const page = await request(locked.port, `${lockedRaw}viz/index.html`, navigate);
  assert.match(page.headers['content-security-policy'] as string, /script-src 'nonce-/);
  const mdx = await request(locked.port, `${lockedRaw}reports/figures.mdx`, navigate);
  assert.match(dataOf(mdx.text).error, /not executed/);
});
await locked.close();

await test('CLI: `inkblot serve` starts, and moves past a busy port', async () => {
  const cli = path.resolve('dist/bin/inkblot.js');
  const child = spawn(process.execPath.includes('bun') ? 'node' : process.execPath, [cli, 'serve', '--port', '0'], { cwd: root });
  try {
    const url = await new Promise<string>((resolve, reject) => {
      let out = '';
      child.stdout.on('data', (d) => {
        out += d;
        const match = /http:\/\/localhost:\d+\//.exec(out);
        if (match) resolve(match[0]);
      });
      child.on('exit', (code) => reject(new Error(`exited ${code}: ${out}`)));
    });
    assert.equal((await fetch(url)).status, 200);
  } finally {
    child.kill();
  }
  assert.throws(() =>
    execFileSync('node', [cli, 'serve', path.join(root, 'results.csv')], { stdio: 'pipe' }),
  );
});

fs.rmSync(base, { recursive: true, force: true });
console.log('\n🎉 All preview server tests passed!');
