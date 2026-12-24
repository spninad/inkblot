import React from 'react';
import hljs from 'highlight.js/lib/common';

const HIGHLIGHT_LIMIT = 300_000;

function highlight(code: string, language?: string): string {
  if (language && hljs.getLanguage(language) && code.length <= HIGHLIGHT_LIMIT)
    return hljs.highlight(code, { language, ignoreIllegals: true }).value;
  return code.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
}

const numbers = (code: string) => {
  let lines = 1;
  for (let i = code.indexOf('\n'); i !== -1; i = code.indexOf('\n', i + 1)) lines++;
  return Array.from({ length: lines }, (_, i) => i + 1).join('\n');
};

/** Highlighted, line-numbered view of a source file. */
export function SourceView({ code, language }: { code: string; language?: string }) {
  const html = React.useMemo(() => highlight(code, language), [code, language]);
  return (
    <div className="source">
      <pre className="source-gutter" aria-hidden="true">
        {numbers(code)}
      </pre>
      <pre className="source-code">
        <code className="hljs" dangerouslySetInnerHTML={{ __html: html }} />
      </pre>
    </div>
  );
}

/** A textarea laid over its own highlighted text, so typing stays native. */
export function SourceEditor({
  value,
  language,
  onChange,
}: {
  value: string;
  language?: string;
  onChange(value: string): void;
}) {
  const html = React.useMemo(() => highlight(value, language), [value, language]);
  function keyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape') event.currentTarget.blur(); // lets keyboard users Tab away
    if (event.key !== 'Tab' || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // execCommand keeps the browser's undo history, unlike assigning `value`.
    document.execCommand('insertText', false, '  ');
  }
  return (
    <div className="source source-editor">
      <pre className="source-gutter" aria-hidden="true">
        {numbers(value)}
      </pre>
      <div className="source-layers">
        <pre className="source-code" aria-hidden="true">
          <code className="hljs" dangerouslySetInnerHTML={{ __html: `${html}\n ` }} />
        </pre>
        <textarea
          aria-label="Source editor"
          value={value}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          wrap="off"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={keyDown}
        />
      </div>
    </div>
  );
}
