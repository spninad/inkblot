import { compile } from '@mdx-js/mdx';
import matter from 'gray-matter';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeSlug from 'rehype-slug';
import rehypeRaw from 'rehype-raw';
import { remarkExtractToc } from './toc.js';
import type { CompileReportOptions, CompiledReport, TocEntry } from './types.js';

export async function compileReport(
  source: string,
  options: CompileReportOptions = {}
): Promise<CompiledReport> {
  // gray-matter evaluates `---js` front matter with eval unless the engine is replaced.
  const refuse = () => {
    throw new Error('JavaScript front matter is disabled for untrusted documents.');
  };
  const { data: frontmatter, content } = options.untrusted
    ? matter(source, { engines: { javascript: refuse } })
    : matter(source);
  const markdown = options.format === 'md';
  const toc: TocEntry[] = [];

  const remarkPlugins = [
    remarkGfm,
    remarkMath,
    () => remarkExtractToc(toc),
    ...(options.remarkPlugins || []),
  ];

  const rehypePlugins = [
    ...(markdown ? [rehypeRaw, rehypeStripHandlers] : []),
    rehypeSlug,
    rehypeKatex,
    ...(options.rehypePlugins || []),
  ];

  const vfile = await compile(content, {
    outputFormat: 'function-body',
    format: options.format ?? 'mdx',
    development: options.development ?? false,
    remarkPlugins,
    rehypePlugins,
  });

  return {
    code: String(vfile),
    frontmatter,
    toc,
    rawSource: content,
  };
}

/** Raw HTML attributes such as onclick="…" are strings, which React refuses to render. */
function rehypeStripHandlers() {
  const walk = (node: any) => {
    for (const key of Object.keys(node.properties || {})) {
      if (/^on/i.test(key)) delete node.properties[key];
    }
    node.children?.forEach(walk);
  };
  return walk;
}
