import React from 'react';
import { Button } from '../../ui/button.js';
import { api, config, query, rawUrl, watch } from './shared.js';
import { SourceEditor } from './source.js';
import { Frame, type FrameProps } from './frame.js';
import type { DocumentData, FileInfo } from '../types.js';

/** Unsaved work survives navigation checks through this single flag. */
export const unsaved = { current: false };

export function Editor({
  info,
  frame,
  onClose,
}: {
  info: FileInfo;
  frame: Omit<FrameProps, 'live' | 'src' | 'revision' | 'onResources' | 'onHash'>;
  onClose(): void;
}) {
  const live = info.kind === 'markdown' || info.kind === 'mdx';
  const language = config.languages[info.path.split('.').pop()!.toLowerCase()];
  const [text, setText] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState({ content: '', hash: '' });
  const [document_, setDocument] = React.useState<DocumentData | null>(null);
  const [status, setStatus] = React.useState('');
  const [version, setVersion] = React.useState('');
  const [conflict, setConflict] = React.useState<string | null>(null);
  const dirty = text !== null && text !== saved.content;
  const crlf = React.useRef(false);
  const state = React.useRef({ dirty, saved });
  state.current = { dirty, saved };

  const load = React.useCallback(async () => {
    const source = await api<{ content: string; hash: string; version: string }>(
      `source${query(info.path)}`,
    );
    setVersion(source.version);
    // Browsers normalize textarea line endings; compare in the same form.
    crlf.current = source.content.includes('\r\n');
    const content = source.content.replace(/\r\n/g, '\n');
    setSaved({ content, hash: source.hash });
    setText(content);
    setConflict(null);
  }, [info.path]);

  React.useEffect(() => {
    load().catch((error) => setStatus(error.message));
  }, [load]);

  // Pick up changes made elsewhere while there is nothing to lose.
  React.useEffect(() => {
    if (!version) return;
    async function changed() {
      const source = await api<{ hash: string }>(`source${query(info.path)}`);
      if (source.hash === state.current.saved.hash) return;
      if (state.current.dirty) setConflict(source.hash);
      else await load();
    }
    return watch([info.path], () => void changed().catch((e) => setStatus(e.message)), {
      [info.path]: version,
    });
  }, [info.path, load, version]);

  React.useEffect(() => {
    unsaved.current = dirty;
    return () => void (unsaved.current = false);
  }, [dirty]);

  React.useEffect(() => {
    if (!live || text === null) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const data = await api<DocumentData>('preview', {
          method: 'POST',
          body: { path: info.path, source: text },
        });
        if (!stale) setDocument(data);
      } catch (error: any) {
        if (!stale) setStatus(error.message);
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text, info.path, live]);

  async function save(hash = saved.hash) {
    if (text === null) return;
    setStatus('Saving…');
    try {
      const content = crlf.current ? text.replace(/\n/g, '\r\n') : text;
      const result = await api<{ hash: string }>('source', {
        method: 'PUT',
        body: { path: info.path, content, hash },
      });
      setSaved({ content: text, hash: result.hash });
      setConflict(null);
      setStatus('Saved');
    } catch (error: any) {
      if (error.status === 409) setConflict(error.body.hash);
      setStatus(error.message);
    }
  }

  const saveRef = React.useRef(save);
  saveRef.current = save;
  React.useEffect(() => {
    function keyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (state.current.dirty) void saveRef.current();
      }
    }
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  }, []);

  return (
    <div className="editor">
      <div className="editor-bar">
        <span role="status">{dirty ? 'Unsaved changes' : status || 'No changes'}</span>
        <Button size="sm" disabled={!dirty} onClick={() => void save()}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Done
        </Button>
      </div>
      {conflict && (
        <div className="editor-conflict" role="alert">
          <span>This file changed on disk while you were editing.</span>
          <Button size="sm" variant="outline" onClick={() => void load()}>
            Discard mine and reload
          </Button>
          <Button size="sm" variant="destructive" onClick={() => void save(conflict)}>
            Overwrite
          </Button>
        </div>
      )}
      <div className={live ? 'editor-panes split' : 'editor-panes'}>
        {text === null ? (
          <p className="notice">{status || 'Loading…'}</p>
        ) : (
          <SourceEditor
            value={text}
            language={language}
            onChange={(value) => {
              setText(value);
              setStatus('');
            }}
          />
        )}
        {live && (
          <Frame
            {...frame}
            src={`${rawUrl(info.path)}?mode=${frame.mode}`}
            revision={0}
            live={document_}
            onHash={() => {}}
            onResources={() => {}}
          />
        )}
      </div>
    </div>
  );
}
