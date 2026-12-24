import React from 'react';
import { createRoot } from 'react-dom/client';
import { Code, ExternalLink, Eye, FoldVertical, PanelLeft, Pencil } from 'lucide-react';
import { Button } from '../../ui/button.js';
import { Input } from '../../ui/input.js';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../../ui/breadcrumb.js';
import { AppearanceControls } from '../../interactive/toolbar.js';
import { PortalContainerContext } from '../../interactive/context.js';
import { api, config, formatSize, formatTime, query, rawUrl, viewUrl, watch } from './shared.js';
import { EntryIcon, Tree, useListing } from './tree.js';
import { Preview } from './preview.js';
import { Editor, unsaved } from './editor.js';
import type { EntryInfo, FileInfo, SearchResult } from '../types.js';

interface Location {
  path: string;
  hash: string;
  source: boolean;
  edit: boolean;
}

function readLocation(): Location {
  const params = new URLSearchParams(location.search);
  let path = '';
  try {
    path = decodeURIComponent(location.pathname.replace(/^\/(view\/?)?/, '')).replace(/\/+$/, '');
  } catch {}
  return {
    path,
    hash: location.hash,
    source: params.has('source'),
    edit: config.edit && params.has('edit'),
  };
}

const mayLeave = () => !unsaved.current || window.confirm('Discard unsaved changes?');

/** Effective color mode, to hand to sandboxed documents which cannot read storage. */
function useColorMode() {
  const read = () => document.documentElement.getAttribute('data-color-mode') || '';
  const [mode, setMode] = React.useState(read);
  React.useEffect(() => {
    const observer = new MutationObserver(() => setMode(read()));
    observer.observe(document.documentElement, { attributeFilter: ['data-color-mode'] });
    setMode(read());
    return () => observer.disconnect();
  }, []);
  return mode;
}

const ancestors = (path: string) =>
  path.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/'));

function Search({ onPick, onClear }: { onPick(url: string): void; onClear?: () => void }) {
  const [text, setText] = React.useState('');
  const [result, setResult] = React.useState<SearchResult>();
  const [active, setActive] = React.useState(0);
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    setResult(undefined);
    setActive(0);
    if (!text.trim()) return;
    let stale = false;
    const timer = setTimeout(() => {
      api<SearchResult>(`search?q=${encodeURIComponent(text)}`)
        .then((value) => !stale && setResult(value))
        .catch(() => {});
    }, 150);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text]);
  React.useEffect(() => {
    function keyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) {
        event.preventDefault();
        input.current?.focus();
      }
    }
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  }, []);
  const results = result?.results || [];
  function pick(index: number) {
    const found = results[index];
    if (!found) return;
    onPick(viewUrl(found.path, found.type === 'dir'));
    setText('');
    input.current?.blur();
  }
  return (
    <div className={text ? 'search searching' : 'search'}>
      <Input
        ref={input}
        type="search"
        value={text}
        placeholder="Search filenames  /"
        aria-label="Search filenames"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') setActive((i) => Math.min(i + 1, results.length - 1));
          else if (event.key === 'ArrowUp') setActive((i) => Math.max(i - 1, 0));
          else if (event.key === 'Enter') pick(active);
          else if (event.key === 'Escape') {
            setText('');
            onClear?.();
          } else return;
          event.preventDefault();
        }}
      />
      {text.trim() && (
        <ul className="search-results" aria-label="Search results">
          {!result && <li className="tree-note">Searching…</li>}
          {result && !results.length && <li className="tree-note">No matching files</li>}
          {results.map((r, i) => (
            <li key={r.path}>
              <a
                href={viewUrl(r.path, r.type === 'dir')}
                className={i === active ? 'active' : undefined}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                  event.preventDefault();
                  event.stopPropagation();
                  pick(i);
                }}
              >
                <EntryIcon name={r.path} type={r.type} />
                <span>
                  {r.path.split('/').pop()}
                  <small>{r.path.split('/').slice(0, -1).join('/')}</small>
                </span>
              </a>
            </li>
          ))}
          {result?.truncated && (
            <li className="tree-note">Results are partial. Type more to narrow them.</li>
          )}
        </ul>
      )}
    </div>
  );
}

function Directory({ path }: { path: string }) {
  const { listing, error } = useListing(path, true);
  const [sort, setSort] = React.useState<'name' | 'mtime' | 'size'>('name');
  if (error) return <p className="notice">{error}</p>;
  if (!listing) return <p className="notice">Loading…</p>;
  const entries = [...listing.entries];
  if (sort !== 'name') entries.sort((a: EntryInfo, b: EntryInfo) => b[sort] - a[sort]);
  if (!entries.length) return <p className="notice">This folder is empty.</p>;
  const header = (key: typeof sort, label: string) => (
    <th aria-sort={sort === key ? (key === 'name' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => setSort(key)}>
        {label}
      </button>
    </th>
  );
  return (
    <div className="directory">
      <table>
        <thead>
          <tr>
            {header('name', 'Name')}
            {header('size', 'Size')}
            {header('mtime', 'Modified')}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.path}>
              <td>
                <a href={viewUrl(entry.path, entry.type === 'dir')} data-nav>
                  <EntryIcon name={entry.name} type={entry.type} />
                  <span>{entry.name}</span>
                </a>
              </td>
              <td>{entry.type === 'dir' ? '' : formatSize(entry.size)}</td>
              <td>{formatTime(entry.mtime)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {listing.truncated && <p className="notice">Only the first entries are shown.</p>}
    </div>
  );
}

/** Says what is missing, and lists the closest folder that does exist. */
function NotFound({ path, message }: { path: string; message: string }) {
  const [parent, setParent] = React.useState<string>();
  React.useEffect(() => {
    let stale = false;
    setParent(undefined);
    (async () => {
      const parts = path.split('/');
      while (parts.length && !stale) {
        parts.pop();
        const candidate = parts.join('/');
        const info = await api<FileInfo>(`info${query(candidate)}`).catch(() => null);
        if (info?.type === 'dir') {
          if (!stale) setParent(candidate);
          return;
        }
      }
    })();
    return () => void (stale = true);
  }, [path]);
  const folder = parent ? parent : config.name;
  return (
    <>
      <div className="fallback not-found">
        <h2>{message === 'Not found' ? '404 · Not found' : message}</h2>
        <p>
          <code>{path}</code>
        </p>
        {parent !== undefined && (
          <p>
            Here is what is in{' '}
            <a href={viewUrl(parent, true)} data-nav>
              {folder}
            </a>
            . This page opens by itself if the file appears.
          </p>
        )}
      </div>
      {parent !== undefined && <Directory key={parent} path={parent} />}
    </>
  );
}

/** Metadata for the current path, refreshed when it or anything it loaded changes. */
function useFile(path: string) {
  const [state, setState] = React.useState<{ path: string; info?: FileInfo; error?: string }>();
  const [revision, setRevision] = React.useState(0);
  const [resources, setResources] = React.useState<{ path: string; files: string[] }>({
    path,
    files: [],
  });
  React.useEffect(() => {
    let stale = false;
    let stop = () => {};
    const reload = () => setRevision((r) => r + 1);
    api<FileInfo>(`info${query(path)}`)
      .then((info) => {
        if (stale) return;
        setState({ path, info });
        if (info.type === 'file') stop = watch([path], reload, { [path]: info.version });
      })
      .catch((error) => {
        if (stale) return;
        setState({ path, error: error.message });
        stop = watch([path], reload, { [path]: null as unknown as string });
      });
    return () => {
      stale = true;
      stop();
    };
  }, [path, revision]);
  const loaded = resources.path === path ? resources.files.join('\n') : '';
  React.useEffect(
    () => (loaded ? watch(loaded.split('\n'), () => setRevision((r) => r + 1)) : undefined),
    [loaded],
  );
  const addResources = (files: string[]) =>
    setResources((previous) => {
      const kept = previous.path === path ? previous.files : [];
      const next = [...new Set([...kept, ...files.filter((f) => f !== path)])].slice(0, 200);
      return previous.path === path && next.length === kept.length
        ? previous
        : { path, files: next };
    });
  return { ...(state?.path === path ? state : {}), revision, addResources };
}

function App() {
  const [at, setAt] = React.useState(readLocation);
  const atRef = React.useRef(at);
  atRef.current = at;
  const mode = useColorMode();
  const [sidebar, setSidebar] = React.useState(() => window.innerWidth > 760);
  const [expanded, setExpanded] = React.useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(sessionStorage.getItem('inkblot-expanded') || '[]'));
    } catch {
      return new Set();
    }
  });
  const file = useFile(at.path);
  const { info, error } = file;
  const dir = info?.type === 'dir';

  React.useEffect(() => {
    try {
      sessionStorage.setItem('inkblot-expanded', JSON.stringify([...expanded]));
    } catch {}
  }, [expanded]);
  // Deep links reveal their place in the tree.
  React.useEffect(() => {
    if (!at.path) return;
    const parents = ancestors(at.path).slice(0, dir ? undefined : -1);
    setExpanded((previous) => new Set([...previous, ...parents]));
  }, [at.path, dir]);
  React.useEffect(() => {
    document.title = `${at.path.split('/').pop() || config.name} · Inkblot`;
  }, [at.path]);

  function go(url: string, replace = false) {
    const next = new URL(url, location.href);
    const changesFile = next.pathname !== location.pathname || next.search !== location.search;
    if (changesFile && !mayLeave()) return;
    if (changesFile) unsaved.current = false;
    history[replace ? 'replaceState' : 'pushState'](null, '', next);
    setAt(readLocation());
    if (window.innerWidth <= 760) setSidebar(false);
  }

  React.useEffect(() => {
    let url = location.href;
    function pop() {
      if (!mayLeave()) {
        history.pushState(null, '', url);
        return;
      }
      unsaved.current = false;
      url = location.href;
      setAt(readLocation());
    }
    const remember = setInterval(() => (url = location.href), 200);
    const unload = (event: BeforeUnloadEvent) => {
      if (unsaved.current) event.preventDefault();
    };
    window.addEventListener('popstate', pop);
    window.addEventListener('beforeunload', unload);
    return () => {
      clearInterval(remember);
      window.removeEventListener('popstate', pop);
      window.removeEventListener('beforeunload', unload);
    };
  }, []);

  // Plain clicks on internal links stay in the app; modified clicks open tabs.
  function click(event: React.MouseEvent) {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[data-nav]');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    go(link.href);
  }

  const frame = {
    path: at.path,
    title: at.path,
    mode,
    hash: at.hash,
    onOpen(path: string, hash: string, newTab: boolean) {
      const url = viewUrl(path) + hash;
      if (newTab) window.open(url, '_blank', 'noopener');
      else go(url);
    },
    onHash(hash: string) {
      if (hash === atRef.current.hash) return;
      history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
      // Remember it without reloading the frame, which already shows this anchor.
      atRef.current.hash = hash;
    },
    onResources: file.addResources,
  };

  const crumbs = at.path ? ancestors(at.path) : [];
  const toggles = info?.kind && ['markdown', 'mdx', 'html', 'csv', 'json'].includes(info.kind);
  const svg = info?.kind === 'image' && at.path.toLowerCase().endsWith('.svg');
  const editable =
    config.edit &&
    info?.type === 'file' &&
    (svg || !['image', 'pdf', 'video', 'audio', 'binary'].includes(info.kind!));
  const base = viewUrl(at.path);

  return (
    <div className={sidebar ? 'app' : 'app sidebar-closed'} onClick={click}>
      <header className="app-header">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Toggle file tree"
          aria-expanded={sidebar}
          onClick={() => setSidebar(!sidebar)}
        >
          <PanelLeft />
        </Button>
        <Breadcrumb className="crumbs">
          <BreadcrumbList>
            <BreadcrumbItem>
              {crumbs.length ? (
                <BreadcrumbLink href="/" data-nav>
                  {config.name}
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage>{config.name}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
            {crumbs.map((crumb, i) => (
              <React.Fragment key={crumb}>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  {i < crumbs.length - 1 ? (
                    <BreadcrumbLink href={viewUrl(crumb, true)} data-nav>
                      {crumb.split('/').pop()}
                    </BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage>{crumb.split('/').pop()}</BreadcrumbPage>
                  )}
                </BreadcrumbItem>
              </React.Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>
        <div className="actions">
          {(toggles || svg) && !at.edit && (
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={at.source}
              onClick={() => go(at.source ? base : `${base}?source=1`)}
            >
              {at.source ? <Eye /> : <Code />}
              <span>{at.source ? 'Preview' : 'Source'}</span>
            </Button>
          )}
          {editable && !at.edit && (
            <Button variant="ghost" size="sm" onClick={() => go(`${base}?edit=1`)}>
              <Pencil />
              <span>Edit</span>
            </Button>
          )}
          {info?.type === 'file' && (
            <Button variant="ghost" size="icon-sm" asChild>
              <a
                href={rawUrl(at.path)}
                target="_blank"
                rel="noopener"
                aria-label="Open file in new tab"
                title="Open file in new tab"
              >
                <ExternalLink />
              </a>
            </Button>
          )}
          <AppearanceControls appearance={{ theme: config.theme, themes: [] }} />
        </div>
      </header>
      <aside className="sidebar" aria-label="File explorer">
        <div className="sidebar-tools">
          <Search onPick={(url) => go(url)} />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Collapse all folders"
            title="Collapse all folders"
            onClick={() => setExpanded(new Set())}
          >
            <FoldVertical />
          </Button>
        </div>
        <nav>
          <Tree
            path=""
            depth={0}
            current={at.path}
            expanded={expanded}
            toggle={(path) =>
              setExpanded((previous) => {
                const next = new Set(previous);
                if (!next.delete(path)) next.add(path);
                return next;
              })
            }
          />
        </nav>
      </aside>
      <main className="pane">
        {error ? (
          <NotFound path={at.path} message={error} />
        ) : !info ? (
          <p className="notice">Loading…</p>
        ) : dir ? (
          <Directory path={at.path} />
        ) : at.edit && editable ? (
          <Editor key={at.path} info={info} frame={frame} onClose={() => go(base)} />
        ) : (
          <Preview
            key={at.path}
            info={info}
            revision={file.revision}
            source={at.source}
            frame={frame}
          />
        )}
      </main>
    </div>
  );
}

function Root() {
  const [element, setElement] = React.useState<HTMLDivElement | null>(null);
  return (
    <div ref={setElement} className="app-root">
      <PortalContainerContext.Provider value={element}>
        {element && <App />}
      </PortalContainerContext.Provider>
    </div>
  );
}

createRoot(document.getElementById('app')!).render(<Root />);
