import React from 'react';
import {
  ChevronRight,
  File,
  FileCode,
  FileText,
  Film,
  Folder,
  Globe,
  Image as ImageIcon,
  Table2,
} from 'lucide-react';
import { api, query, viewUrl, watch } from './shared.js';
import type { Listing } from '../types.js';

const ICONS: [RegExp, typeof File][] = [
  [/\.(md|mdx|markdown|txt|pdf|log)$/i, FileText],
  [/\.(html?|xhtml)$/i, Globe],
  [/\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i, ImageIcon],
  [/\.(mp4|webm|mov|mp3|wav|ogg)$/i, Film],
  [/\.(csv|tsv)$/i, Table2],
  [/\.(jsx?|tsx?|py|rs|go|java|c|cpp|h|sh|json|ya?ml|toml|css|sql|rb|jl|r)$/i, FileCode],
];

export function EntryIcon({ name, type }: { name: string; type: 'dir' | 'file' }) {
  const Icon = type === 'dir' ? Folder : ICONS.find(([re]) => re.test(name))?.[1] || File;
  return <Icon size={15} aria-hidden="true" />;
}

/** A directory listing that stays current while something displays it. */
export function useListing(path: string, enabled: boolean) {
  const [listing, setListing] = React.useState<Listing>();
  const [error, setError] = React.useState('');
  const [revision, setRevision] = React.useState(0);
  React.useEffect(() => {
    if (!enabled) return;
    let stale = false;
    let stop = () => {};
    api<Listing>(`list${query(path)}`)
      .then((value) => {
        if (stale) return;
        setListing(value);
        setError('');
        stop = watch([path], () => setRevision((r) => r + 1), { [path]: value.version });
      })
      .catch((e) => {
        if (stale) return;
        setListing(undefined);
        setError(e.message);
        stop = watch([path], () => setRevision((r) => r + 1));
      });
    return () => {
      stale = true;
      stop();
    };
  }, [path, enabled, revision]);
  return { listing: listing?.path === path ? listing : undefined, error };
}

export interface TreeProps {
  expanded: Set<string>;
  current: string;
  toggle(path: string): void;
}

export function Tree({ path, depth, ...props }: TreeProps & { path: string; depth: number }) {
  const { listing, error } = useListing(path, true);
  const indent = { paddingLeft: depth * 14 + 8 };
  if (error) return <p className="tree-note" style={indent}>{error}</p>;
  if (!listing) return <p className="tree-note" style={indent}>Loading…</p>;
  return (
    <ul role={depth ? 'group' : 'tree'} aria-label={depth ? undefined : 'Files'}>
      {listing.entries.map((entry) => {
        const dir = entry.type === 'dir';
        const open = dir && props.expanded.has(entry.path);
        return (
          <li
            key={entry.path}
            role="treeitem"
            aria-expanded={dir ? open : undefined}
            aria-selected={entry.path === props.current}
          >
            <div
              className={entry.path === props.current ? 'tree-row active' : 'tree-row'}
              style={{ paddingLeft: depth * 14 + 4 }}
            >
              {dir ? (
                <button
                  type="button"
                  className="tree-toggle"
                  aria-label={`${open ? 'Collapse' : 'Expand'} ${entry.name}`}
                  onClick={() => props.toggle(entry.path)}
                >
                  <ChevronRight size={14} />
                </button>
              ) : (
                <span className="tree-toggle" />
              )}
              <a href={viewUrl(entry.path, dir)} title={entry.name} data-nav>
                <EntryIcon name={entry.name} type={entry.type} />
                <span>{entry.name}</span>
              </a>
            </div>
            {open && <Tree {...props} path={entry.path} depth={depth + 1} />}
          </li>
        );
      })}
      {!listing.entries.length && <li className="tree-note" style={indent}>Empty folder</li>}
      {listing.truncated && (
        <li className="tree-note" style={indent}>
          Only the first entries are shown.
        </li>
      )}
    </ul>
  );
}
