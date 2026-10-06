# Scientific MDX Component Library

Inkblot provides a standardized library of React components tailored for technical papers, scientific reports, and research summaries.

All components are automatically available in the MDX execution scope without requiring `import` statements at the top of the document.

---

## Document Layout

### `<Report>`
Top-level layout container that renders the sticky sidebar Table of Contents on desktop, collapsible TOC on mobile, masthead header, and main article grid.

| Prop | Type | Description |
| :--- | :--- | :--- |
| `title` | `string` | Report title displayed in the masthead. |
| `date` | `string` | Publication date string. |
| `abstract` | `ReactNode \| string` | Abstract text or formatted `<Abstract>` block. |
| `toc` | `TocItem[]` | Table of Contents hierarchy. |

---

### `<Section>` and `<Subsection>`
Numbered sections and subsections that automatically generate anchor IDs for TOC linking.

```mdx
<Section number="1" title="Introduction" id="intro">
  Content for section 1...

  <Subsection number="1.1" title="Problem Formulation" id="problem">
    Content for section 1.1...
  </Subsection>
</Section>
```

---

### `<Abstract>`
Dedicated container for academic abstracts with centered subtitle styling.

```mdx
<Abstract title="Abstract">
  <p>This report compares brewing methods...</p>
</Abstract>
```

---

## Data Presentation

### `<Table>`
Publication-grade scientific table supporting tabular numerals, right-aligned numeric columns, and row highlighting.

```mdx
<Table
  caption={<><b>Table 2.</b> Evaluation of brewing methods.</>}
  columns={[
    { key: "method", label: "Method" },
    { key: "cups", label: "Cups", numeric: true },
    { key: "liked", label: "Liked", numeric: true },
    { key: "ci", label: "95% Interval", numeric: true }
  ]}
  data={[
    { method: "French press", cups: 20, liked: "65%", ci: "43% to 82%" },
    { method: "Pour-over", cups: 20, liked: "80%", ci: "58% to 92%" }
  ]}
  highlightRows={[1]}
/>
```

---

### `<SummaryTable>`
Compact overview table for listing several reports with their outcomes.

```mdx
<SummaryTable
  caption={<><b>Table 1.</b> Reports and outcomes.</>}
  headers={["Study", "Question", "Setting", "Outcome"]}
  rows={[
    {
      id: 1,
      title: "Grind size",
      subtitle: "Does a finer grind improve the cup?",
      href: "#s1",
      setting: "Burr grinder",
      outcome: "Clear improvement"
    }
  ]}
/>
```

---

## Scientific Charts & Visualizations

### `<Figure>`
Figure frame with title, subtitle, optional legend, caption, and accessible data table toggle.

```mdx
<Figure
  id="fig-1"
  title="Figure 1. Extraction over time."
  caption="Comparison across six batches."
>
  {/* Chart content */}
</Figure>
```

---

### `<DotPlot>`
Generates publication-quality dot-row and forest plots with confidence intervals, stems, dodges, and interactive tooltips.

```mdx
<DotPlot
  rows={['Coarse', 'Medium', 'Medium-fine', 'Fine']}
  rowHead="Grind"
  metric="Preference"
  labelW={120}
  x={{
    min: 0,
    max: 1,
    ticks: [0, 0.25, 0.5, 0.75, 1],
    format: "percent",
    label: "Preference"
  }}
  series={[
    {
      name: "Light roast",
      color: "--s0",
      values: [
        { v: 0.350, lo: 0.250, hi: 0.470 },
        { v: 0.550, lo: 0.430, hi: 0.660 },
        { v: 0.350, lo: 0.250, hi: 0.470 },
        { v: 0.720, lo: 0.600, hi: 0.820 }
      ]
    },
    {
      name: "Dark roast",
      color: "--s1",
      values: [
        { v: 0.550, lo: 0.430, hi: 0.660 },
        { v: 0.550, lo: 0.430, hi: 0.660 },
        { v: 0.350, lo: 0.250, hi: 0.470 },
        { v: 0.400, lo: 0.290, hi: 0.520 }
      ]
    }
  ]}
  legend={true}
  showDataTable={true}
/>
```

---

### `<XYPlot>`
Generates XY line, frontier, and scatter plots with interactive hover hit points.

```mdx
<XYPlot
  x={{ min: 0, max: 70, ticks: [0, 20, 40, 60], format: "percent", label: "Time saved" }}
  y={{ min: 0, max: 100, ticks: [0, 25, 50, 75, 100], format: "percent", label: "Cup score" }}
  points={[
    { x: 0, y: 100, name: "Pour-over", label: "pour-over" },
    { x: 30, y: 80, name: "French press", label: "press" }
  ]}
  extra={[
    { x: 5, y: 95, name: "Best recipe", label: "best: 95%" }
  ]}
  showDataTable={true}
/>
```

---

### `<Diagram>`
Container for SVG workflow and architecture diagrams with pre-styled arrow markers (`markerEnd="url(#ah)"`).

```mdx
<Diagram viewBox="0 0 780 200" ariaLabel="Flow Diagram">
  <rect x="20" y="50" width="120" height="60" rx="6" className="dg-box" />
  <text x="80" y="85" textAnchor="middle" className="dg-t">Grinder</text>

  <line x1="140" y1="80" x2="220" y2="80" className="dg-line" markerEnd="url(#ah)" />

  <rect x="220" y="50" width="120" height="60" rx="6" className="dg-box-accent" />
  <text x="280" y="85" textAnchor="middle" className="dg-t">Brewer</text>
</Diagram>
```

---

## Interactive Primitives

### `<Question>`
Indented callout box with accent left border for highlighting central questions.

```mdx
<Question>
Which single adjustment improves a sour cup the most?
</Question>
```

---

### `<Aside>` (alias: `<Callout>`)
Styled card for supplementary commentary, background notes, or technical caveats.

```mdx
<Aside title="A note on freshness">
Ground coffee loses aroma quickly, so grind just before brewing.
</Aside>
```

---

### `<Tabs>` and `<Tab>`
Interactive tab switcher for presenting alternative datasets or comparative views.

```mdx
<Tabs items={[
  { label: "Pour-over", content: <p>Pour-over notes...</p> },
  { label: "French press", content: <p>French press notes...</p> }
]} />
```

---

### `<Collapse>`
Scientific collapsible details disclosure block.

```mdx
<Collapse summary="Click to view the extraction formula">
  <Equation math="E = \frac{m_{\text{cup}} c}{m_{\text{dry}}}" />
</Collapse>
```

---

### `<Glossary>` and `<GlossaryItem>`
Two-column definition list for terminology and definitions.

```mdx
<Glossary>
  <GlossaryItem term="Extraction">
    The share of the dry coffee that dissolves into the cup.
  </GlossaryItem>
  <GlossaryItem term="Brew ratio">
    The weight of water used per unit weight of coffee.
  </GlossaryItem>
</Glossary>
```

---

## Mathematical Typography

### `<Equation>` (alias: `<Math>`)
Displays centered, beautifully rendered mathematical equations via KaTeX.

```mdx
<Equation math="T(t) = T_{\text{room}} + (T_0 - T_{\text{room}}) e^{-kt}" />
```
