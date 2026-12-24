import React from 'react';
import { config } from './shared.js';
import type { DocumentData } from '../types.js';

const SANDBOX =
  'allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads';

export interface FrameProps {
  /** Path below the root. */
  path: string;
  src: string;
  title: string;
  /** Changes when the file, or something it loaded, changed on disk. */
  revision: number;
  mode: string;
  /** Unsaved editor content to show instead of the file. */
  live?: DocumentData | null;
  onOpen(path: string, hash: string, newTab: boolean): void;
  onHash(hash: string): void;
  onResources(paths: string[]): void;
}

function localPath(pathname: string): string | null {
  if (!pathname.startsWith(config.raw)) return null;
  try {
    return decodeURIComponent(pathname.slice(config.raw.length));
  } catch {
    return null;
  }
}

/** A sandboxed preview. Its messages are untrusted and only ever select files. */
export function Frame(props: FrameProps) {
  const ref = React.useRef<HTMLIFrameElement>(null);
  const latest = React.useRef(props);
  latest.current = props;
  const scroll = React.useRef(0);
  const [initialSrc, setSrc] = React.useState(props.src);
  React.useEffect(() => setSrc(latest.current.src), [props.path, props.revision]);

  const post = (message: object) =>
    ref.current?.contentWindow?.postMessage({ inkblot: true, ...message }, '*');

  React.useEffect(() => {
    function receive(event: MessageEvent) {
      const data = event.data;
      if (event.source !== ref.current?.contentWindow || data?.inkblot !== true) return;
      const current = latest.current;
      if (data.type === 'scroll') scroll.current = Number(data.y) || 0;
      else if (data.type === 'resources' && Array.isArray(data.paths)) {
        const paths = data.paths.map((p: unknown) => localPath(String(p)));
        current.onResources(paths.filter((p: string | null): p is string => p !== null));
      } else if (data.type === 'location' || data.type === 'open') {
        const path = localPath(String(data.path));
        if (path === null) return;
        const hash = String(data.hash || '');
        if (data.type === 'open') current.onOpen(path, hash, data.newTab === true);
        else if (path === current.path) current.onHash(hash);
        else current.onOpen(path, hash, false); // the page navigated itself
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  React.useEffect(() => post({ type: 'mode', mode: props.mode }), [props.mode]);
  React.useEffect(() => {
    if (props.live) post({ type: 'render', data: props.live });
  }, [props.live]);
  React.useEffect(() => void (scroll.current = 0), [props.path]);

  return (
    <iframe
      // A new element per revision reloads without adding browser history entries.
      key={`${initialSrc}#${props.revision}`}
      ref={ref}
      className="preview-frame"
      title={props.title}
      sandbox={SANDBOX}
      src={initialSrc}
      onLoad={() => {
        post({ type: 'mode', mode: latest.current.mode });
        if (latest.current.live) post({ type: 'render', data: latest.current.live });
        // Documents render after load, so give them a moment before scrolling.
        const y = scroll.current;
        if (y) setTimeout(() => post({ type: 'restore', y }), 80);
      }}
    />
  );
}
