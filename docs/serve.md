# Directory preview: `inkblot serve`

Browse any directory in the browser. No project, configuration or build step.

```sh
inkblot serve              # the current directory
inkblot serve ./results    # another directory
```

The explorer opens at `http://localhost:8000/`. If port 8000 is taken, the next free port is used.

| Option | Effect |
| --- | --- |
| `-p, --port <port>` | Listen on this port. Fails if it is taken. |
| `--host <host>` | Interface to bind. Default `127.0.0.1`. |
| `-o, --open` | Open the explorer in a browser. |
| `--edit` | Enable the source and Markdown/MDX editors, with saving. |
| `--no-watch` | Do not refresh when files change. |
| `--no-scripts` | Disable scripts in previewed files. |
| `--hidden` | Include dotfiles and dot-directories. |
| `-t, --theme <theme>` | Theme for the explorer and all documents. |

## Remote machines

```sh
# on the remote machine
inkblot serve ~/experiments --port 8000
# on yours
ssh -L 8000:localhost:8000 user@remote
```

Any local port works, for example `-L 9000:localhost:8000`.

The default bind is loopback, but **other users on the same machine can still connect** to it,
just as with any local web server. On a shared host, serve only what they may read.

## What is previewed

| Files | Preview |
| --- | --- |
| `.md`, `.markdown` | Inkblot report layout with GFM tables, KaTeX math and syntax highlighting. Plain Markdown: `{…}` and `<` are literal text, and raw HTML is kept without event handlers. |
| `.mdx` | The same, plus Inkblot's scientific components. `import` is not supported. |
| `.html` | The page itself, with its scripts, styles, relative links and assets. |
| Images, SVG, PDF, video, audio | Native browser viewers. |
| `.csv`, `.tsv` | Sortable table (first 2,000 rows of the first 1 MB). |
| `.json` | Pretty-printed and highlighted. |
| Source and text | Highlighted, with line numbers. Unknown extensions are sniffed. |
| Anything else | Name, size and a download button. |

Press `/` to search filenames. Search walks the tree when you type, so nothing is indexed at startup.
It skips `node_modules`, virtual environments and symlinked directories.

Plain paths, as you would type them for any static file server, redirect to the file's page.
A missing path shows a 404 page listing the nearest folder that exists.

Every file has its own URL (`/view/path/to/file`), so links can be shared over the same tunnel,
opened in new tabs and navigated with back and forward.

Previews refresh when the file changes, including images and data files that a page or report loaded.
Only what is on screen is checked (once a second), so large trees cost nothing extra.

## Editing

With `--edit`, **Edit** opens a source editor for any UTF-8 text file up to 4 MB. Markdown and MDX
show a live preview beside it. `Ctrl+S` / `Cmd+S` saves. If the file changed on disk in the meantime,
you choose between reloading and overwriting. Line endings and file permissions are preserved.
Files cannot be created, renamed or deleted.

Without `--edit`, nothing in the served directory is written.

## Untrusted directories

HTML, SVG and MDX can contain programs. The server never evaluates them: MDX is compiled on the
server and executed only in the browser, and JavaScript front matter (`---js`) is refused.

In the browser, previewed files run in a sandbox with an opaque origin. They cannot reach the
explorer, save files, or read cookies. Requests outside the served directory (including through
symlinks) and to hidden files are refused.

**What the sandbox does not stop:** a script in a previewed page can read other non-hidden files in
the served directory, as it could under any static file server, and send them over the network.
For directories you do not trust, use `--no-scripts`. HTML then renders without its scripts and MDX
is shown as source.

Consequences of the sandbox for your own pages: `localStorage` and `sessionStorage` last only until
reload, cookies and service workers are unavailable, and root-absolute URLs such as `/assets/x.css`
do not resolve. Use relative URLs.

Fonts for the interface and math-free text may load from Google Fonts, and 3D plots load three.js
from a CDN. Math fonts are served locally.
