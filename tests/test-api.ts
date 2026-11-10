import assert from 'node:assert';
import { compileReport, renderReportToHtml, getTheme, academicTheme, modernTheme } from '../dist/index.js';

async function runTests() {
  console.log('🧪 Starting Inkblot API integration tests...\n');

  // Test 1: compileReport with frontmatter & TOC extraction
  console.log('Test 1: compileReport() frontmatter and TOC extraction');
  const sampleMdx = `---
title: "A Practical Guide to Brewing Coffee"
date: "2026-10-06"
abstract: "An illustrative look at brewing variables."
theme: "academic"
---

<Section number="1" title="Introduction" id="sec-intro">

Fresh beans make a clear difference.

<Subsection number="1.1" title="Background" id="sec-bg">

Roast level changes how beans extract.

</Subsection>

</Section>

<Section number="2" title="Methods" id="sec-methods">

We change one variable at a time.

</Section>
`;

  const compiled = await compileReport(sampleMdx);
  assert.strictEqual(compiled.frontmatter.title, 'A Practical Guide to Brewing Coffee');
  assert.strictEqual(compiled.frontmatter.date, '2026-10-06');
  assert.strictEqual(compiled.frontmatter.theme, 'academic');
  assert.ok(compiled.code.length > 0, 'Compiled code should not be empty');
  assert.strictEqual(compiled.toc.length, 3, 'TOC should have 3 entries');
  assert.strictEqual(compiled.toc[0].title, 'Introduction');
  assert.strictEqual(compiled.toc[0].number, '1');
  assert.strictEqual(compiled.toc[1].title, 'Background');
  assert.strictEqual(compiled.toc[1].number, '1.1');
  assert.strictEqual(compiled.toc[2].title, 'Methods');
  assert.strictEqual(compiled.toc[2].number, '2');
  console.log('  ✅ compileReport passed\n');

  // Test 2: renderReportToHtml standalone output
  console.log('Test 2: renderReportToHtml() standalone HTML');
  const res = await renderReportToHtml(sampleMdx, { standalone: true });
  assert.ok(res.html.includes('<!doctype html>'), 'Must include doctype');
  assert.ok(res.html.includes('<title>A Practical Guide to Brewing Coffee</title>'));
  assert.ok(res.html.includes('class="inkblot-page page"'));
  assert.ok(res.html.includes('class="inkblot-toc toc"'));
  assert.ok(res.html.includes('id="inkblot-tip"'));
  assert.ok(res.css.includes('--bg: #fcfcfb;'), 'Default academic theme should be included');
  console.log('  ✅ renderReportToHtml standalone passed\n');

  // Test 3: renderReportToHtml component-only output (standalone: false)
  console.log('Test 3: renderReportToHtml() component-only for Next.js SSR');
  const compRes = await renderReportToHtml(sampleMdx, { standalone: false });
  assert.ok(!compRes.html.includes('<!doctype html>'), 'Component HTML should not include doctype');
  assert.ok(compRes.html.includes('A Practical Guide to Brewing Coffee'));
  assert.ok(compRes.html.includes('sec-intro'));
  console.log('  ✅ renderReportToHtml component-only passed\n');

  // Test 4: Alternative Theme (Modern Sans)
  console.log('Test 4: Configurable Themes (modern)');
  const modernRes = await renderReportToHtml(sampleMdx, { theme: 'modern', standalone: true });
  assert.ok(modernRes.html.includes('data-theme="modern"'));
  assert.ok(modernRes.css.includes(`--bg: ${modernTheme.light.bg};`), 'Modern theme background should be used');
  console.log('  ✅ Modern theme passed\n');

  // Test 5: Scientific Primitives rendering (Tables, Question, Aside, Equations)
  console.log('Test 5: Scientific Primitives rendering');
  const richMdx = `---
title: "Rich Components"
---

<Question>
Does a finer grind improve the cup?
</Question>

<Aside title="Key Insight">
Extraction is uneven across the coffee bed.
</Aside>

<Table
  columns={[{ key: "name", label: "Model" }, { key: "score", label: "Score", numeric: true }]}
  data={[{ name: "Pour-over", score: "80%" }, { name: "French press", score: "65%" }]}
/>

<Equation math="E = mc^2" />
`;

  const richRes = await renderReportToHtml(richMdx);
  assert.ok(richRes.html.includes('class="question"'));
  assert.ok(richRes.html.includes('Does a finer grind improve the cup?'));
  assert.ok(richRes.html.includes('class="aside"'));
  assert.ok(richRes.html.includes('Key Insight'));
  assert.ok(richRes.html.includes('Pour-over'));
  assert.ok(richRes.html.includes('katex'));
  console.log('  ✅ Rich components rendering passed\n');

  console.log('🎉 All API integration tests completed successfully!');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
