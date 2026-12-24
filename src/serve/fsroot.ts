/**
 * Read access to one directory tree. Every path from a request goes through
 * `resolve`, which refuses anything whose real location is outside the root.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { EntryInfo, FileInfo, FileKind, Listing, SearchResult } from './types.js';

const MAX_ENTRIES = 5000;
const SEARCH_LIMIT = 100;
const SEARCH_SCAN_LIMIT = 50_000;
const SEARCH_TIME_MS = 1500;
/** Skipped by filename search only; the tree still shows them. */
const SEARCH_SKIP = new Set(['node_modules', '__pycache__', 'venv', 'site-packages']);

export class FsError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface Resolved {
  /** Real, symlink-free absolute path. */
  abs: string;
  /** Normalized request path, `/`-separated, empty for the root. */
  rel: string;
  stat: fs.Stats;
}

export function versionOf(stat: fs.Stats): string {
  return `${stat.mtimeMs}-${stat.ctimeMs}-${stat.size}-${stat.ino}`;
}

export class FsRoot {
  readonly root: string;
  constructor(
    directory: string,
    readonly showHidden = false,
  ) {
    this.root = fs.realpathSync(path.resolve(directory));
    if (!fs.statSync(this.root).isDirectory()) throw new Error(`Not a directory: ${directory}`);
  }

  private hidden(segment: string): boolean {
    return !this.showHidden && segment.startsWith('.');
  }

  private allowedReal(real: string): boolean {
    if (real === this.root) return true;
    const relative = path.relative(this.root, real);
    if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`)) return false;
    if (path.isAbsolute(relative)) return false;
    // A visible symlink must not expose a hidden target such as `.env`.
    return !relative.split(path.sep).some((segment) => this.hidden(segment));
  }

  async resolve(request: string): Promise<Resolved> {
    const segments = request.split('/').filter((s) => s !== '' && s !== '.');
    for (const segment of segments) {
      if (segment === '..' || segment.includes('\0') || segment.includes(path.sep))
        throw new FsError(403, 'Path is not allowed');
      if (this.hidden(segment)) throw new FsError(404, 'Not found');
    }
    let abs: string;
    try {
      abs = await fs.promises.realpath(path.join(this.root, ...segments));
    } catch (error: any) {
      if (error.code === 'EACCES' || error.code === 'EPERM')
        throw new FsError(403, 'Permission denied');
      throw new FsError(404, 'Not found');
    }
    if (!this.allowedReal(abs)) throw new FsError(403, 'Path is outside the served directory');
    const stat = await fs.promises.stat(abs);
    // Opening a FIFO or device would block or never end.
    if (!stat.isFile() && !stat.isDirectory()) throw new FsError(403, 'Not a regular file');
    return { abs, rel: segments.join('/'), stat };
  }

  async file(request: string): Promise<Resolved> {
    const found = await this.resolve(request);
    if (!found.stat.isFile()) throw new FsError(404, 'Not a file');
    return found;
  }

  private async entry(rel: string, dirent: fs.Dirent): Promise<EntryInfo | null> {
    if (this.hidden(dirent.name)) return null;
    try {
      const found = await this.resolve(rel ? `${rel}/${dirent.name}` : dirent.name);
      const isDir = found.stat.isDirectory();
      return {
        name: dirent.name,
        path: found.rel,
        type: isDir ? 'dir' : 'file',
        size: isDir ? 0 : found.stat.size,
        mtime: found.stat.mtimeMs,
      };
    } catch {
      return null; // Broken or escaping symlinks and special files are not listed.
    }
  }

  async list(request: string): Promise<Listing> {
    const dir = await this.resolve(request);
    if (!dir.stat.isDirectory()) throw new FsError(404, 'Not a directory');
    let dirents: fs.Dirent[];
    try {
      dirents = await fs.promises.readdir(dir.abs, { withFileTypes: true });
    } catch {
      throw new FsError(403, 'Permission denied');
    }
    dirents = dirents.filter((d) => !this.hidden(d.name));
    dirents.sort(
      (a, b) =>
        Number(b.isDirectory()) - Number(a.isDirectory()) ||
        a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
    const entries: EntryInfo[] = [];
    const page = dirents.slice(0, MAX_ENTRIES);
    for (let i = 0; i < page.length; i += 64) {
      const batch = await Promise.all(page.slice(i, i + 64).map((d) => this.entry(dir.rel, d)));
      for (const item of batch) if (item) entries.push(item);
    }
    // Symlinked directories sort with directories.
    entries.sort((a, b) => Number(b.type === 'dir') - Number(a.type === 'dir'));
    return {
      path: dir.rel,
      version: versionOf(dir.stat),
      entries,
      truncated: dirents.length > MAX_ENTRIES,
    };
  }

  /** Breadth-first filename search, performed on demand with bounded work. */
  async search(query: string): Promise<SearchResult> {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const results: SearchResult['results'] = [];
    let truncated = false;
    let scanned = 0;
    if (!terms.length) return { results, truncated };
    const deadline = Date.now() + SEARCH_TIME_MS;
    const queue = [''];
    for (let next = 0; next < queue.length && results.length < SEARCH_LIMIT; next++) {
      if (scanned > SEARCH_SCAN_LIMIT || Date.now() > deadline) {
        truncated = true;
        break;
      }
      const rel = queue[next];
      let dir: fs.Dir;
      try {
        dir = await fs.promises.opendir(path.join(this.root, rel));
      } catch {
        continue;
      }
      for await (const dirent of dir) {
        if (++scanned > SEARCH_SCAN_LIMIT) break;
        if (this.hidden(dirent.name)) continue;
        const child = rel ? `${rel}/${dirent.name}` : dirent.name;
        // Symlinked directories are not followed, which also prevents cycles.
        if (dirent.isDirectory() && !SEARCH_SKIP.has(dirent.name)) queue.push(child);
        const haystack = child.toLowerCase();
        const name = dirent.name.toLowerCase();
        // At least one term names the entry itself; the rest may match parent folders.
        if (!terms.every((t) => haystack.includes(t)) || !terms.some((t) => name.includes(t)))
          continue;
        // Do not name links that lead outside the root or to hidden files.
        if (dirent.isSymbolicLink() && !(await this.resolve(child).catch(() => null))) continue;
        if (results.length >= SEARCH_LIMIT) {
          truncated = true;
          continue;
        }
        results.push({ path: child, type: dirent.isDirectory() ? 'dir' : 'file' });
      }
    }
    const depth = (p: string) => p.split('/').length;
    results.sort(
      (a, b) =>
        depth(a.path) - depth(b.path) || a.path.localeCompare(b.path, undefined, { numeric: true }),
    );
    return { results, truncated };
  }

  async info(request: string): Promise<FileInfo> {
    const found = await this.resolve(request);
    const base = {
      path: found.rel,
      size: found.stat.size,
      mtime: found.stat.mtimeMs,
      version: versionOf(found.stat),
    };
    if (found.stat.isDirectory()) return { ...base, type: 'dir' };
    const named = kindFromName(found.rel);
    const kind: FileKind =
      named !== 'unknown' ? named : (await looksLikeText(found.abs)) ? 'text' : 'binary';
    return { ...base, type: 'file', kind };
  }
}

export const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  xhtml: 'application/xhtml+xml; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  cjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  map: 'application/json; charset=utf-8',
  wasm: 'application/wasm',
  xml: 'application/xml; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  csv: 'text/csv; charset=utf-8',
  tsv: 'text/tab-separated-values; charset=utf-8',
};

/** Source extensions and the highlight.js language for each. */
export const LANGUAGES: Record<string, string> = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  py: 'python', rb: 'ruby', rs: 'rust', go: 'go', java: 'java', kt: 'kotlin',
  swift: 'swift', c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', hpp: 'cpp', cs: 'csharp',
  php: 'php', lua: 'lua', r: 'r', sh: 'bash', bash: 'bash', zsh: 'bash',
  sql: 'sql', yaml: 'yaml', yml: 'yaml', toml: 'ini', ini: 'ini', cfg: 'ini',
  css: 'css', scss: 'scss', less: 'less', xml: 'xml', diff: 'diff', patch: 'diff',
  md: 'markdown', mdx: 'markdown', html: 'xml', htm: 'xml', svg: 'xml',
  json: 'json', jsonl: 'json', ipynb: 'json', graphql: 'graphql', pl: 'perl',
  makefile: 'makefile', dockerfile: 'bash', tf: 'ini', jl: 'julia', tex: 'latex',
};

const TEXT_NAMES = new Set(['txt', 'text', 'log', 'out', 'err', 'env', 'lock', 'csv', 'tsv', 'bib']);

export function extensionOf(file: string): string {
  const name = path.basename(file).toLowerCase();
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1) : name;
}

export function kindFromName(file: string): FileKind | 'unknown' {
  const ext = extensionOf(file);
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  if (ext === 'mdx') return 'mdx';
  if (ext === 'html' || ext === 'htm' || ext === 'xhtml') return 'html';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'csv' || ext === 'tsv') return 'csv';
  if (ext === 'json') return 'json';
  const mime = MIME[ext];
  if (mime?.startsWith('image/')) return 'image';
  if (mime?.startsWith('video/')) return 'video';
  if (mime?.startsWith('audio/')) return 'audio';
  if (LANGUAGES[ext]) return 'code';
  if (TEXT_NAMES.has(ext)) return 'text';
  return 'unknown';
}

export async function looksLikeText(abs: string): Promise<boolean> {
  const handle = await fs.promises.open(abs, 'r');
  try {
    const buffer = Buffer.alloc(8192);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return !buffer.subarray(0, bytesRead).includes(0);
  } finally {
    await handle.close();
  }
}
