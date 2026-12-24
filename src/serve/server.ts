import http from 'node:http';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { getFullReportCss, resolvePackageFile } from '../compiler/css.js';
import { getTheme, getFontHeadTags } from '../themes/index.js';
import {
  FsError,
  FsRoot,
  LANGUAGES,
  MIME,
  extensionOf,
  kindFromName,
  looksLikeText,
  versionOf,
  type Resolved,
} from './fsroot.js';
import { compileDocument, MAX_DOCUMENT_BYTES } from './document.js';
import { injectBridge } from './bridge.js';
import type { AppConfig, DocumentData } from './types.js';

export interface ServeOptions {
  directory?: string;
  port?: number;
  host?: string;
  watch?: boolean;
  edit?: boolean;
  /** false disables every script in previewed files. */
  scripts?: boolean;
  hidden?: boolean;
  theme?: string;
}

export interface PreviewServer {
  server: http.Server;
  url: string;
  port: number;
  root: string;
  close(): Promise<void>;
}

const DEFAULT_PORT = 8000;
const MAX_BODY = 8 * 1024 * 1024;
const MAX_HTML_INJECT = 32 * 1024 * 1024;
const SANDBOX =
  'sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads';
const KATEX_CDN = /https:\/\/cdn\.jsdelivr\.net\/npm\/katex@[\d.]+\/dist\/fonts\//g;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const embedJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');
const hashOf = (data: Buffer | string) => crypto.createHash('sha256').update(data).digest('hex');

function allowedHost(header: string | undefined, bound: string): boolean {
  if (!header) return false;
  let name: string;
  try {
    name = new URL(`http://${header}`).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return false;
  }
  if (name === 'localhost' || name.endsWith('.localhost') || name === '127.0.0.1' || name === '::1')
    return true;
  if (name === bound.toLowerCase()) return true;
  if (bound === '0.0.0.0' || bound === '::') {
    const machine = os.hostname().toLowerCase();
    return net.isIP(name) !== 0 || name === machine || name === `${machine.split('.')[0]}.local`;
  }
  return false;
}

async function readBody(req: http.IncomingMessage): Promise<any> {
  if (!String(req.headers['content-type']).startsWith('application/json'))
    throw new FsError(415, 'Expected application/json');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new FsError(413, 'Request is too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new FsError(400, 'Invalid JSON');
  }
}

function send(res: http.ServerResponse, status: number, type: string, body: string | Buffer) {
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}
const json = (res: http.ServerResponse, value: unknown, status = 200) =>
  send(res, status, MIME.json, JSON.stringify(value));

/** For a browser tab pointed at a file URL that no longer resolves. */
function errorPage(status: number, message: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${status} · Inkblot</title>
<style>:root{color-scheme:light dark}body{font:16px/1.6 system-ui,sans-serif;display:grid;place-content:center;min-height:90vh;margin:0;padding:24px;text-align:center}h1{font-size:48px;margin:0;opacity:.35}a{color:inherit}</style></head>
<body><h1>${status}</h1><p>${escapeHtml(message)}</p><p><a href="/" target="_top">Browse files</a></p></body></html>`;
}

const wantsPage = (req: http.IncomingMessage) => String(req.headers.accept).includes('text/html');

export async function createPreviewServer(options: ServeOptions = {}): Promise<PreviewServer> {
  const files = new FsRoot(options.directory || '.', options.hidden);
  const host = options.host || '127.0.0.1';
  const watch = options.watch !== false;
  const scripts = options.scripts !== false;
  const edit = options.edit === true;
  const theme = options.theme ? getTheme(options.theme).name : undefined;
  if (options.theme && theme !== options.theme) throw new Error(`Unknown theme: ${options.theme}`);
  const appTheme = theme || 'modern';
  // Unguessable prefix for file URLs: other websites cannot read them.
  const token = crypto.randomBytes(16).toString('hex');
  const editToken = crypto.randomBytes(16).toString('hex');
  const rawPrefix = `/_inkblot/raw/${token}/`;

  const asset = (name: string) => fs.readFileSync(resolvePackageFile(`dist/serve/${name}`));
  const katexFonts = path.join(
    path.dirname(createRequire(import.meta.url).resolve('katex/dist/katex.min.css')),
    'fonts',
  );
  const cssCache = new Map<string, string>();
  function css(name: string, extra: string): string {
    const key = `${name}:${extra}`;
    let value = cssCache.get(key);
    if (!value) {
      value = `${getFullReportCss(name)}\n${asset('highlight.css')}\n${asset(extra)}`.replace(
        KATEX_CDN,
        '/_inkblot/static/katex/',
      );
      cssCache.set(key, value);
    }
    return value;
  }

  function appShell(): string {
    const config: AppConfig = {
      name: path.basename(files.root) || files.root,
      raw: rawPrefix,
      edit,
      editToken: edit ? editToken : '',
      watch,
      scripts,
      theme: appTheme,
      languages: LANGUAGES,
    };
    return `<!doctype html>
<html lang="en" class="inkblot-root" data-inkblot-root data-inkblot-generated data-theme="${appTheme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(config.name)} · Inkblot</title>
<link rel="icon" href="data:,">
<script>try{var m=JSON.parse(localStorage.getItem('inkblot-appearance:report:/_inkblot/app')||'{}').mode;if(m==='light'||m==='dark')document.documentElement.setAttribute('data-color-mode',m)}catch(e){}</script>
${getFontHeadTags(appTheme)}
<link rel="stylesheet" href="/_inkblot/static/app.css">
</head>
<body>
<div id="app"></div>
<script type="application/json" id="inkblot-config">${embedJson(config)}</script>
<script src="/_inkblot/static/app.js"></script>
</body>
</html>`;
  }

  function documentShell(data: DocumentData, title: string, nonce: string): string {
    const name = getTheme(data.theme).name;
    return `<!doctype html>
<html lang="en" class="inkblot-root" data-inkblot-root data-theme="${name}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="icon" href="data:,">
${getFontHeadTags(name)}
<link rel="stylesheet" href="/_inkblot/static/document.css?theme=${name}">
</head>
<body>
<div id="inkblot-tip" class="inkblot-tip" hidden></div>
<div id="document"></div>
<script type="application/json" id="inkblot-data">${embedJson(data)}</script>
<script nonce="${nonce}" src="/_inkblot/static/document.js"></script>
</body>
</html>`;
  }

  async function readDocument(found: Resolved, kind: 'markdown' | 'mdx'): Promise<DocumentData> {
    if (found.stat.size > MAX_DOCUMENT_BYTES)
      return { error: 'This document is too large to render.', source: '', theme: appTheme };
    const source = await fs.promises.readFile(found.abs, 'utf8');
    // MDX is a program, so it is shown as source when scripts are off.
    if (kind === 'mdx' && !scripts)
      return {
        error: 'MDX is not executed while --no-scripts is set.',
        source,
        theme: appTheme,
      };
    return compileDocument(source, kind, theme);
  }

  function stream(req: http.IncomingMessage, res: http.ServerResponse, found: Resolved) {
    const size = found.stat.size;
    let start = 0;
    let end = size - 1;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    res.setHeader('Accept-Ranges', 'bytes');
    if (range && (range[1] || range[2])) {
      if (range[1]) {
        start = Number(range[1]);
        if (range[2]) end = Math.min(end, Number(range[2]));
      } else start = Math.max(0, size - Number(range[2]));
      if (start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` });
        return res.end();
      }
      res.statusCode = 206;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    }
    res.setHeader('Content-Length', Math.max(0, end - start + 1));
    if (req.method === 'HEAD' || size === 0) return res.end();
    // `end` pins the length so a file that grows mid-response cannot overrun it.
    const source = fs.createReadStream(found.abs, { start, end });
    source.on('error', () => res.destroy());
    res.on('close', () => source.destroy());
    source.pipe(res);
  }

  /** A file from the served directory: untrusted content. */
  async function raw(req: http.IncomingMessage, res: http.ServerResponse, url: URL, rel: string) {
    let found = await files.resolve(rel);
    const navigation = wantsPage(req) && !url.searchParams.has('raw');
    if (found.stat.isDirectory()) {
      if (!url.pathname.endsWith('/')) {
        res.writeHead(302, { Location: `${url.pathname}/${url.search}` });
        return res.end();
      }
      found = await files.file(`${found.rel}/index.html`);
    }
    const kind = kindFromName(found.rel);
    const nonce = crypto.randomBytes(12).toString('base64');
    // Opaque origin for anything a browser might execute, even in its own tab.
    // PDF viewers refuse to run sandboxed, and PDF content cannot reach this origin.
    let policy = kind === 'pdf' ? '' : SANDBOX;
    if (policy && !scripts) {
      policy += `; script-src 'nonce-${nonce}'`;
      if (kind === 'markdown')
        policy += ` 'unsafe-eval' http://${req.headers.host}/_inkblot/static/`;
    }
    if (policy) res.setHeader('Content-Security-Policy', policy);
    // Sandboxed pages have a null origin; fetch() and module scripts need CORS.
    res.setHeader('Access-Control-Allow-Origin', '*');

    if (navigation && (kind === 'markdown' || kind === 'mdx')) {
      const data = await readDocument(found, kind);
      const page = documentShell(data, path.basename(found.rel), nonce);
      return send(res, 200, MIME.html, injectBridge(page, nonce));
    }
    if (navigation && kind === 'html' && found.stat.size <= MAX_HTML_INJECT) {
      const page = await fs.promises.readFile(found.abs, 'utf8');
      return send(res, 200, MIME.html, injectBridge(page, scripts ? undefined : nonce));
    }
    const ext = extensionOf(found.rel);
    let type = MIME[ext];
    if (!type) {
      type = (await looksLikeText(found.abs))
        ? 'text/plain; charset=utf-8'
        : 'application/octet-stream';
    }
    res.setHeader('Content-Type', type);
    if (url.searchParams.has('download'))
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(found.rel))}`,
      );
    stream(req, res, found);
  }

  function requireEdit(req: http.IncomingMessage) {
    if (!edit) throw new FsError(403, 'Editing is disabled. Start with --edit.');
    if (req.headers['x-inkblot-edit'] !== editToken) throw new FsError(403, 'Invalid edit token');
  }

  /** Any UTF-8 text file inside the root can be opened in the source editor. */
  async function editable(request: string) {
    const found = await files.file(request);
    if (found.stat.size > MAX_DOCUMENT_BYTES) throw new FsError(413, 'File is too large to edit');
    const bytes = await fs.promises.readFile(found.abs);
    const content = bytes.toString('utf8');
    // Saving a file that does not survive the round trip would corrupt it.
    if (bytes.includes(0) || !Buffer.from(content, 'utf8').equals(bytes))
      throw new FsError(415, 'Only UTF-8 text files can be edited');
    return { found, content, kind: kindFromName(found.rel) };
  }

  async function save(found: Resolved, content: string) {
    // Write beside the target and rename, so readers never see a partial file.
    const temporary = `${found.abs}.inkblot-${crypto.randomBytes(6).toString('hex')}.tmp`;
    try {
      await fs.promises.writeFile(temporary, content, { flag: 'wx', mode: found.stat.mode });
      await fs.promises.chmod(temporary, found.stat.mode);
      await fs.promises.rename(temporary, found.abs);
    } finally {
      await fs.promises.rm(temporary, { force: true });
    }
  }

  async function api(req: http.IncomingMessage, res: http.ServerResponse, url: URL, name: string) {
    const target = url.searchParams.get('path') || '';
    const method = req.method;
    if (method === 'GET' && name === 'list') return json(res, await files.list(target));
    if (method === 'GET' && name === 'info') return json(res, await files.info(target));
    if (method === 'GET' && name === 'search')
      return json(res, await files.search(url.searchParams.get('q') || ''));
    if (method === 'POST' && name === 'stat') {
      const { paths } = await readBody(req);
      if (!Array.isArray(paths) || paths.length > 500) throw new FsError(400, 'Invalid paths');
      const versions: Record<string, string | null> = {};
      await Promise.all(
        paths.map(async (p) => {
          try {
            versions[p] = versionOf((await files.resolve(String(p))).stat);
          } catch {
            versions[p] = null;
          }
        }),
      );
      return json(res, { versions });
    }
    if (name === 'source' && method === 'GET') {
      requireEdit(req);
      const { found, content } = await editable(target);
      // The version is from before the read, so a concurrent write is still noticed.
      return json(res, { content, hash: hashOf(content), version: versionOf(found.stat) });
    }
    if (name === 'source' && method === 'PUT') {
      requireEdit(req);
      const body = await readBody(req);
      if (typeof body.content !== 'string') throw new FsError(400, 'Missing content');
      const { found, content } = await editable(String(body.path));
      const current = hashOf(content);
      if (body.hash !== current)
        return json(res, { error: 'The file changed on disk.', hash: current }, 409);
      await save(found, body.content);
      return json(res, { hash: hashOf(body.content) });
    }
    if (name === 'preview' && method === 'POST') {
      requireEdit(req);
      const body = await readBody(req);
      const { kind } = await editable(String(body.path));
      if (kind !== 'markdown' && kind !== 'mdx')
        throw new FsError(400, 'Live preview is for Markdown and MDX');
      if (kind === 'mdx' && !scripts)
        return json(res, {
          error: 'MDX is not executed while --no-scripts is set.',
          source: String(body.source),
          theme: appTheme,
        });
      return json(res, await compileDocument(String(body.source), kind, theme));
    }
    throw new FsError(404, 'Not found');
  }

  async function route(req: http.IncomingMessage, res: http.ServerResponse) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer'); // file URLs carry the token
    res.setHeader('Cache-Control', 'no-store');
    // Rejects DNS-rebinding pages that point their own name at this server.
    if (!allowedHost(req.headers.host, host)) throw new FsError(403, 'Unexpected Host header');
    const url = new URL(req.url || '/', 'http://localhost');
    // `new URL` collapses dot segments, including percent-encoded ones.
    let pathname: string;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      throw new FsError(400, 'Malformed URL');
    }
    const readOnly = req.method === 'GET' || req.method === 'HEAD';

    if (pathname.startsWith(rawPrefix)) {
      if (!readOnly) throw new FsError(405, 'Method not allowed');
      return raw(req, res, url, pathname.slice(rawPrefix.length));
    }
    if (pathname.startsWith('/_inkblot/api/'))
      return api(req, res, url, pathname.slice('/_inkblot/api/'.length));
    if (!readOnly) throw new FsError(405, 'Method not allowed');
    if (pathname.startsWith('/_inkblot/static/')) {
      const name = pathname.slice('/_inkblot/static/'.length);
      res.setHeader('Access-Control-Allow-Origin', '*'); // fonts load from sandboxed pages
      if (name === 'app.js' || name === 'document.js')
        return send(res, 200, MIME.js, asset(name));
      if (name === 'app.css') return send(res, 200, MIME.css, css(appTheme, 'app.css'));
      if (name === 'document.css')
        return send(
          res,
          200,
          MIME.css,
          css(getTheme(url.searchParams.get('theme') || undefined).name, 'document.css'),
        );
      const font = /^katex\/(KaTeX_[\w-]+\.(woff2|woff|ttf))$/.exec(name);
      if (font)
        return send(res, 200, MIME[font[2]], await fs.promises.readFile(path.join(katexFonts, font[1])));
      throw new FsError(404, 'Not found');
    }
    const shell = (status: number) => {
      res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
      return send(res, status, MIME.html, appShell());
    };
    const statusOf = (rel: string) =>
      files.resolve(rel).then(
        () => 200,
        (error) => (error instanceof FsError ? error.status : 500),
      );
    if (pathname === '/' || pathname === '/view') return shell(200);
    if (pathname.startsWith('/view/')) return shell(await statusOf(pathname.slice('/view/'.length)));
    if (pathname.startsWith('/_inkblot/') || !wantsPage(req)) throw new FsError(404, 'Not found');
    // A path typed as for any static file server: send it to its page in the explorer.
    const found = await files.resolve(pathname.slice(1)).catch(() => null);
    if (!found) return shell(await statusOf(pathname.slice(1)));
    const encoded = found.rel.split('/').map(encodeURIComponent).join('/');
    const slash = found.stat.isDirectory() && encoded ? '/' : '';
    res.writeHead(302, { Location: `/view/${encoded}${slash}${url.search}` });
    res.end();
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch((error) => {
      const status = error instanceof FsError ? error.status : error.code === 'ENOENT' ? 404 : 500;
      if (status === 500) console.error(error);
      if (res.headersSent) return res.destroy();
      const message = status === 500 ? 'Internal error' : error instanceof FsError ? error.message : 'Not found';
      if (wantsPage(req) && !req.url?.startsWith('/_inkblot/api/'))
        return send(res, status, MIME.html, errorPage(status, message));
      json(res, { error: message }, status);
    });
  });

  // Without an explicit port, move past one that is already taken.
  const explicit = options.port !== undefined;
  let port = explicit ? options.port! : DEFAULT_PORT;
  for (;;) {
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          resolve();
        });
      });
      break;
    } catch (error: any) {
      if (error.code !== 'EADDRINUSE' || explicit || port >= DEFAULT_PORT + 50) throw error;
      port++;
    }
  }
  port = (server.address() as net.AddressInfo).port;
  const shown = ['0.0.0.0', '::', '127.0.0.1', '::1'].includes(host) ? 'localhost' : host;
  return {
    server,
    port,
    root: files.root,
    url: `http://${shown.includes(':') ? `[${shown}]` : shown}:${port}/`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
