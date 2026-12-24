/**
 * Markdown and MDX are compiled here and evaluated only in the sandboxed
 * browser document, never in the server process.
 */
import rehypeHighlight from 'rehype-highlight';
import { compileReport } from '../compiler/compile.js';
import type { DocumentData } from './types.js';

export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;

function text(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

export async function compileDocument(
  source: string,
  kind: 'markdown' | 'mdx',
  themeOverride?: string,
): Promise<DocumentData> {
  try {
    const compiled = await compileReport(source, {
      format: kind === 'markdown' ? 'md' : 'mdx',
      untrusted: true,
      rehypePlugins: [[rehypeHighlight, { detect: false }]],
    });
    const { frontmatter } = compiled;
    return {
      code: compiled.code,
      title: text(frontmatter.title),
      date: text(frontmatter.date),
      abstract: text(frontmatter.abstract),
      toc: compiled.toc,
      theme: themeOverride || text(frontmatter.theme) || 'academic',
    };
  } catch (error: any) {
    const where = error.line ? ` (line ${error.line}${error.column ? `:${error.column}` : ''})` : '';
    return {
      error: `${error.reason || error.message}${where}`,
      source,
      theme: themeOverride || 'academic',
    };
  }
}
