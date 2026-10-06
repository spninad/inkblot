# Inkblot

> Scientific and technical report generator and component library from MDX.

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Inkblot is both a **reusable library** and a **command-line tool** for authoring, compiling, and rendering interactive, publication-grade scientific reports from MDX documents.

---

## Highlights

- 📄 **Static Output by Default**: Produces standalone single-file HTML reports (with CSS, math, and SVGs embedded), static web directories ready for Vercel/S3, or ZIP archives.
- ⚛️ **Programmatic Web App API**: Render reports directly inside Next.js (SSR, SSG, ISR) or React applications.
- 📊 **Scientific Primitives**: Pre-built components for Dot/Forest plots with 95% confidence intervals, XY trade-off frontiers, data tables, summary tables, question callouts, asides, glossaries, and KaTeX math.
- 🎨 **Configurable Themes**: Beautiful typography inspired by academic monographs (*Literata* + *Inter*), plus modern sans and classic LaTeX themes with light and dark mode.
- ⚡ **Zero-Runtime SVG Charts**: Semantic SVG charts rendered on the server with interactive tooltips and accessible data table toggles.

---

## Quickstart

```bash
# 1. Install
bun add inkblot
# or: npm install inkblot

# 2. Build a standalone single-file HTML report
inkblot build report.mdx

# 3. Generate a static directory deployable directly to Vercel or S3
inkblot build report.mdx --format dir -o dist/ --zip

# 4. Run local preview with live reload
inkblot dev report.mdx --port 3000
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
- [Programmatic API (Next.js / React)](./docs/api.md)
- [Scientific MDX Component Catalog](./docs/components.md)
- [Theme Engine & Styling](./docs/themes.md)
- [System Architecture](./docs/architecture.md)

---

## License

MIT
