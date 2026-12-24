/** Runs inside the sandboxed frame: evaluates compiled Markdown/MDX and renders it. */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { run } from '@mdx-js/mdx';
import * as runtime from 'react/jsx-runtime';
import { defaultComponents } from '../../components/index.js';
import { Report } from '../../components/layout/Report.js';
import { Alert, AlertDescription, AlertTitle } from '../../ui/alert.js';
import type { DocumentData } from '../types.js';

function Failure({ message, source }: { message: string; source: string }) {
  return (
    <div className="inkblot-root document-failure">
      <Alert variant="destructive">
        <AlertTitle>This document could not be rendered</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
      </Alert>
      {source && <pre>{source}</pre>}
    </div>
  );
}

class Boundary extends React.Component<{ children: React.ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <Failure message={this.state.error.message} source="" />
    ) : (
      this.props.children
    );
  }
}

function Ready({ children }: { children: React.ReactNode }) {
  // Tooltips, contents tracking and 3D plots bind to elements after each render.
  React.useEffect(() => {
    document.dispatchEvent(new Event('inkblot:content-ready'));
  });
  return <>{children}</>;
}

const root = createRoot(document.getElementById('document')!);
let sequence = 0;

async function show(data: DocumentData, first: boolean) {
  const current = ++sequence;
  document.documentElement.setAttribute('data-theme', data.theme);
  let content: React.ReactNode;
  if ('error' in data) content = <Failure message={data.error} source={data.source} />;
  else {
    try {
      const { default: MDXContent } = await run(data.code, runtime);
      content = (
        <Report
          title={data.title}
          date={data.date}
          abstract={data.abstract}
          toc={data.toc}
          theme={data.theme}
        >
          <MDXContent components={defaultComponents} />
        </Report>
      );
    } catch (error: any) {
      content = <Failure message={error.message} source="" />;
    }
  }
  if (current !== sequence) return;
  root.render(
    <Boundary key={current}>
      <Ready>{content}</Ready>
    </Boundary>,
  );
  if (first && location.hash) {
    setTimeout(() => {
      document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
    }, 50);
  }
}

function setMode(mode: string | null) {
  if (mode === 'light' || mode === 'dark')
    document.documentElement.setAttribute('data-color-mode', mode);
  else document.documentElement.removeAttribute('data-color-mode');
}

setMode(new URLSearchParams(location.search).get('mode'));
window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.data?.inkblot !== true) return;
  if (event.data.type === 'mode') setMode(event.data.mode);
  if (event.data.type === 'render') void show(event.data.data, false);
});
void show(JSON.parse(document.getElementById('inkblot-data')!.textContent!), true);
