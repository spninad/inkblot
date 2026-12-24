import React from 'react';
import { Button } from '../../ui/button.js';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../ui/table.js';
import { config, formatSize, formatTime, rawUrl } from './shared.js';
import { parseCsv } from './csv.js';
import { SourceView } from './source.js';
import { Frame, type FrameProps } from './frame.js';
import type { FileInfo } from '../types.js';

const TEXT_LIMIT = 1024 * 1024;
const ROW_LIMIT = 2000;

function useText(path: string, revision: number) {
  const [state, setState] = React.useState<{ text: string; truncated: boolean; error?: string }>();
  React.useEffect(() => {
    let stale = false;
    fetch(rawUrl(path), { headers: { Range: `bytes=0-${TEXT_LIMIT - 1}` } })
      .then(async (response) => {
        // An empty file cannot satisfy any range.
        if (response.status === 416) return { text: '', truncated: false };
        if (!response.ok) throw new Error('The file could not be read.');
        const total = Number(response.headers.get('Content-Range')?.split('/')[1] || 0);
        return { text: await response.text(), truncated: total > TEXT_LIMIT };
      })
      .then((value) => !stale && setState(value))
      .catch((error) => !stale && setState({ text: '', truncated: false, error: error.message }));
    return () => void (stale = true);
  }, [path, revision]);
  return state;
}

function CsvTable({ text, delimiter }: { text: string; delimiter: string }) {
  const parsed = React.useMemo(() => parseCsv(text, delimiter, ROW_LIMIT + 1), [text, delimiter]);
  const [sort, setSort] = React.useState<{ column: number; direction: 1 | -1 } | null>(null);
  const [header = [], ...body] = parsed.rows;
  const rows = React.useMemo(() => {
    if (!sort) return body;
    return [...body].sort(
      (a, b) =>
        sort.direction *
        (a[sort.column] || '').localeCompare(b[sort.column] || '', undefined, { numeric: true }),
    );
  }, [parsed, sort]);
  if (!header.length) return <p className="notice">This file is empty.</p>;
  return (
    <div className="data-table">
      <Table>
        <TableHeader>
          <TableRow>
            {header.map((cell, i) => (
              <TableHead key={i}>
                <button
                  type="button"
                  onClick={() =>
                    setSort({ column: i, direction: sort?.column === i ? (-sort.direction as 1) : 1 })
                  }
                >
                  {cell}
                  {sort?.column === i ? (sort.direction === 1 ? ' ↑' : ' ↓') : ''}
                </button>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i}>
              {header.map((_, j) => (
                <TableCell key={j}>{row[j]}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {parsed.truncated && <p className="notice">Showing the first {ROW_LIMIT} rows.</p>}
    </div>
  );
}

function TextPreview({
  info,
  revision,
  source,
}: {
  info: FileInfo;
  revision: number;
  source: boolean;
}) {
  const state = useText(info.path, revision);
  if (!state) return <p className="notice">Loading…</p>;
  if (state.error) return <p className="notice">{state.error}</p>;
  const extension = info.path.split('.').pop()!.toLowerCase();
  const note = state.truncated && (
    <p className="notice">Showing the first {formatSize(TEXT_LIMIT)} of this file.</p>
  );
  if (info.kind === 'csv' && !source)
    return (
      <>
        {note}
        <CsvTable text={state.text} delimiter={extension === 'tsv' ? '\t' : ','} />
      </>
    );
  let code = state.text;
  if (info.kind === 'json' && !source && !state.truncated) {
    try {
      code = JSON.stringify(JSON.parse(code), null, 2);
    } catch {}
  }
  return (
    <>
      {note}
      <SourceView code={code} language={config.languages[extension]} />
    </>
  );
}

export function Preview({
  info,
  revision,
  source,
  frame,
}: {
  info: FileInfo;
  revision: number;
  source: boolean;
  frame: Omit<FrameProps, 'src' | 'revision' | 'live'> & { hash: string };
}) {
  const url = rawUrl(info.path);
  const fresh = `${url}?v=${revision}`;
  const { hash, ...props } = frame;
  if (!source && (info.kind === 'markdown' || info.kind === 'mdx' || info.kind === 'html')) {
    const search = info.kind === 'html' ? '' : `?mode=${frame.mode}`;
    return <Frame {...props} src={`${url}${search}${hash}`} revision={revision} />;
  }
  if (!source && info.kind === 'image')
    return (
      <div className="media">
        <img src={fresh} alt={info.path} />
      </div>
    );
  if (info.kind === 'video')
    return (
      <div className="media">
        <video src={fresh} controls />
      </div>
    );
  if (info.kind === 'audio')
    return (
      <div className="media">
        <audio src={fresh} controls />
      </div>
    );
  if (info.kind === 'pdf')
    // The browser's PDF viewer does not run inside a sandboxed frame.
    return <iframe key={revision} className="preview-frame" title={info.path} src={fresh} />;
  if (info.kind === 'binary')
    return (
      <div className="fallback">
        <h2>No preview for this file type</h2>
        <p>
          {info.path.split('/').pop()} · {formatSize(info.size)} · modified{' '}
          {formatTime(info.mtime)}
        </p>
        <Button asChild>
          <a href={`${url}?download=1&raw=1`} download>
            Download
          </a>
        </Button>
      </div>
    );
  return <TextPreview info={info} revision={revision} source={source} />;
}
