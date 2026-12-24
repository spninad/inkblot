export type FileKind =
  | 'markdown'
  | 'mdx'
  | 'html'
  | 'image'
  | 'pdf'
  | 'video'
  | 'audio'
  | 'csv'
  | 'json'
  | 'code'
  | 'text'
  | 'binary';

export interface EntryInfo {
  name: string;
  path: string;
  type: 'dir' | 'file';
  size: number;
  mtime: number;
}

export interface Listing {
  path: string;
  version: string;
  entries: EntryInfo[];
  truncated: boolean;
}

export interface SearchResult {
  results: { path: string; type: 'dir' | 'file' }[];
  truncated: boolean;
}

export interface FileInfo {
  path: string;
  type: 'dir' | 'file';
  kind?: FileKind;
  size: number;
  mtime: number;
  version: string;
}

/** What the sandboxed document runtime needs to render one Markdown or MDX file. */
export type DocumentData =
  | {
      code: string;
      title?: string;
      date?: string;
      abstract?: string;
      toc: { id: string; title: string; level: number; number?: string | number; sub?: boolean }[];
      theme: string;
    }
  | { error: string; source: string; theme: string };

/** Settings embedded in the app shell. */
export interface AppConfig {
  name: string;
  raw: string;
  edit: boolean;
  editToken: string;
  watch: boolean;
  scripts: boolean;
  theme: string;
  languages: Record<string, string>;
}
