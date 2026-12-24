# Inkblot

Scientific and technical report generator and component library from MDX.

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Inkblot is both a **reusable library** and a **command-line tool** for authoring, compiling, and rendering interactive, publication-grade scientific reports from MDX documents.

---

## Highlights

- 📄 **Static Output by Default**: Produces standalone single-file HTML reports (with CSS, math, and SVGs embedded), static web directories ready for Vercel/S3, or ZIP archives.
- 🌐 **Hugo-like Multi-Page Site Engine**: Build complete report sites and documentation portals with `inkblot.config.ts`, file-system routing, global navigation, sidebars, search index, and on-demand SSR.
- ⚛️ **Next.js Adapter & React API**: Mount full report sites or individual documents in Next.js App Router (`inkblot/next`) with SSR, SSG, or ISR.
- 📊 **Scientific Primitives**: Pre-built components for Dot/Forest plots with 95% confidence intervals, XY trade-off frontiers, data tables, summary tables, question callouts, asides, glossaries, and KaTeX math.
- 🎨 **Configurable Themes**: Beautiful typography inspired by academic monographs (*Literata* + *Inter*), plus Classic and all seven shared design languages (Industrie, Cozy, Modern, Colorful, Glass, Paper, Journal), each with light and dark mode.
- 🧩 **shadcn UI**: Radix Luma components from preset `b1aIdeaGW`, scoped compiled styles, and optional language pickers for sites and standalone reports.
- ⚡ **Zero-Runtime SVG Charts**: Semantic SVG charts rendered on the server with interactive tooltips and accessible data table toggles.

---

## Installation

Install the CLI globally:

```bash
npm install -g inkblot
```

Or run it without installing:

```bash
npx inkblot build report.mdx
```

As a library (React / Next.js), install it as a dependency:

```bash
npm install inkblot
```

Requires Node.js 18 or newer.

## Quickstart

### Preview any directory
```bash
inkblot serve ./results          # browse reports, HTML, plots, CSVs and source
inkblot serve . --edit --open    # with source and live Markdown/MDX editors
```
See [Directory preview](./docs/serve.md).

### 1. Single Report
```bash
# Build standalone single-file HTML report
inkblot build report.mdx

# Live preview
inkblot dev report.mdx --port 3000
```

### 2. Multi-Page Site (Hugo-like)
```bash
# Scaffold a new multi-page report site
inkblot site init my-site

# Start dev server with on-demand SSR & live reload
inkblot site dev

# Build static production site to dist/
inkblot site build
```

---

## Example MDX

```mdx
---
title: "Pour-Over Coffee Notes"
date: "October 2026"
abstract: "An illustrative report on grind size and extraction."
theme: "academic"
---

<Section number="1" title="Introduction" id="intro">

<Question>
Which single adjustment improves a sour cup the most?
</Question>

<Aside title="Grind first">
Change one variable at a time, starting with grind size.
</Aside>

<Figure id="fig-grind" title="Figure 1. Preference by grind.">
  <DotPlot
    rows={['Coarse', 'Medium', 'Medium-fine', 'Fine']}
    x={{ min: 0, max: 1, ticks: [0, 0.25, 0.5, 0.75, 1], format: "percent" }}
    series={[
      { name: "Light roast", color: "--s0", values: [{ v: 0.35, lo: 0.25, hi: 0.47 }, ...] },
      { name: "Dark roast", color: "--s1", values: [{ v: 0.6, lo: 0.48, hi: 0.71 }, ...] }
    ]}
    legend={true}
    showDataTable={true}
  />
</Figure>

<Equation math="E = \frac{m_{\text{cup}} \cdot c}{m_{\text{dry}}}" />

</Section>
```

---

## Documentation

Full documentation is available in the [`docs/`](./docs) directory:

- [Quickstart Guide](./docs/quickstart.md)
- [CLI Reference](./docs/cli.md)
- [Directory Preview (`inkblot serve`)](./docs/serve.md)
- [Programmatic API (Next.js / React)](./docs/api.md)
- [Scientific MDX Component Catalog](./docs/components.md)
- [Theme Engine & Styling](./docs/themes.md)
- [System Architecture](./docs/architecture.md)

---

## Development

```bash
bun install
bun run build     # compile dist/ (tsup + assets)
bun run typecheck
bun run test
```

## License

MIT — see [LICENSE](./LICENSE).
