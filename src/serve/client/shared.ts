import type { AppConfig } from '../types.js';

export const config: AppConfig = JSON.parse(
  document.getElementById('inkblot-config')!.textContent!,
);

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');
export const rawUrl = (path: string) => config.raw + encodePath(path);
export const viewUrl = (path: string, dir = false) =>
  path ? `/view/${encodePath(path)}${dir ? '/' : ''}` : '/';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body: any,
  ) {
    super(message);
  }
}

export async function api<T>(name: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const response = await fetch(`/_inkblot/api/${name}`, {
    method: init?.method,
    headers: {
      ...(config.edit ? { 'X-Inkblot-Edit': config.editToken } : {}),
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const body = await response.json();
  if (!response.ok) throw new ApiError(response.status, body.error || response.statusText, body);
  return body as T;
}

export const query = (path: string) => `?path=${encodeURIComponent(path)}`;

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

export function formatTime(time: number): string {
  return new Date(time).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Polls only what is on screen. Unlike recursive file watching, the cost does
 * not grow with the size of the tree, and it works on network filesystems.
 */
const watchers = new Set<{ paths: string[]; seen: Map<string, string | null>; changed(): void }>();
let polling = false;

export function watch(paths: string[], changed: () => void, known?: Record<string, string>) {
  if (!config.watch) return () => {};
  const watcher = { paths, seen: new Map(Object.entries(known || {})), changed };
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
}

async function poll() {
  if (polling || document.hidden || !watchers.size) return;
  polling = true;
  try {
    const paths = [...new Set([...watchers].flatMap((w) => w.paths))].slice(0, 500);
    const { versions } = await api<{ versions: Record<string, string | null> }>('stat', {
      method: 'POST',
      body: { paths },
    });
    for (const watcher of [...watchers]) {
      let changed = false;
      for (const path of watcher.paths) {
        if (!(path in versions)) continue;
        if (watcher.seen.has(path) && watcher.seen.get(path) !== versions[path]) changed = true;
        watcher.seen.set(path, versions[path]);
      }
      if (changed && watchers.has(watcher)) watcher.changed();
    }
  } catch {
    // The server may be restarting; try again on the next tick.
  } finally {
    polling = false;
  }
}

if (config.watch) {
  setInterval(poll, 1000);
  document.addEventListener('visibilitychange', poll);
}
