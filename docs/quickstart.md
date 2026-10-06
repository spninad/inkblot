# Quickstart Guide

This guide walks you through creating and building your first scientific report using Inkblot.

---

## 1. Create a Report MDX Document

Create a file named `my-report.mdx`:

```mdx
---
title: "Dialling In a Pour-Over"
date: "October 2026"
abstract: |
  How grind size and contact time change extraction. The numbers are
  illustrative.
theme: "academic"
---

<Section number="1" title="Introduction" id="intro">

<Subsection number="1.1" title="Motivation" id="motivation">

A sour cup is usually under-extracted, and a bitter cup over-extracted.

<Question>
Can a finer grind make up for a shorter brew?
</Question>

<Aside title="Starting point">
Try 1 gram of coffee to 16 grams of water and adjust from there.
</Aside>

</Subsection>

<Subsection number="1.2" title="Results" id="results">

<Table
  caption={<><b>Table 1.</b> Tasting scores by brew time.</>}
  columns={[
    { key: "method", label: "Method" },
    { key: "seconds", label: "Seconds", numeric: true },
    { key: "score", label: "Score", numeric: true }
  ]}
  data={[
    { method: "Pour-over", seconds: 210, score: "8.5" },
    { method: "Pour-over", seconds: 180, score: "8.0" },
    { method: "Pour-over", seconds: 120, score: "6.5" }
  ]}
  highlightRows={[1]}
/>

</Subsection>

</Section>

<Section number="2" title="Mathematical Formulation" id="math">

Extraction approaches a maximum over time:

<Equation math="E(t) = E_{\max}\left(1 - e^{-kt}\right)" />

</Section>
```

---

## 2. Compile to Standalone HTML

Run the `inkblot build` command:

```bash
inkblot build my-report.mdx
```

This compiles your MDX document and creates `my-report.html`. This file is completely self-contained with:
- All styles and fonts pre-wired.
- KaTeX math styling inlined.
- Interactive Table of Contents with scroll-spy.
- Zero external build or server dependencies—double-click `my-report.html` to open it in any browser!

---

## 3. Generate a Deployable Web Directory

To deploy your report to static hosting (such as Vercel, S3, or Netlify):

```bash
inkblot build my-report.mdx --format dir -o dist/
```

This generates:
- `dist/index.html`
- `dist/assets/style.css`
- `dist/assets/inkblot.js`

To also generate a ZIP archive of the entire folder:

```bash
inkblot build my-report.mdx --format dir -o dist/ --zip
```

---

## 4. Live Authoring with Dev Mode

To edit your report with live reloads:

```bash
inkblot dev my-report.mdx --port 3000
```

Open `http://localhost:3000` in your browser. Whenever you edit and save `my-report.mdx`, the browser updates automatically.
