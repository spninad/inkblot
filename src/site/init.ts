import fs from 'node:fs';
import path from 'node:path';

export function initSite(targetDir: string = '.'): void {
  const dir = path.resolve(process.cwd(), targetDir);
  fs.mkdirSync(dir, { recursive: true });

  const configPath = path.join(dir, 'inkblot.config.ts');
  const contentDir = path.join(dir, 'content');
  const studiesDir = path.join(contentDir, 'studies');
  const publicDir = path.join(dir, 'public');

  fs.mkdirSync(studiesDir, { recursive: true });
  fs.mkdirSync(publicDir, { recursive: true });

  // 1. inkblot.config.ts
  const configContent = `import { defineConfig } from 'inkblot/site';

export default defineConfig({
  title: 'Coffee Brewing Notes',
  description: 'Example reports built with Inkblot',
  theme: 'academic',
  contentDir: 'content',
  outDir: 'dist',
  nav: [
    { title: 'Home', href: '/' },
    { title: 'Reports', href: '/studies/study-1' },
    { title: 'Benchmarks', href: '/benchmarks' },
  ],
  sidebar: 'auto',
  footer: {
    copyright: '© 2026 The Example Coffee Club.',
  },
});
`;
  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, configContent, 'utf-8');
  }

  // 2. content/index.mdx
  const indexContent = `---
title: "Coffee Brewing Notes"
date: "October 2026"
abstract: |
  A starter site. Replace these example pages with your own reports.
---

<Section number="1" title="Overview">

Use the sidebar or the search box to open a report.

<SummaryTable
  caption={<><b>Example reports</b></>}
  rows={[
    { id: 1, title: "Grind Size and Extraction", subtitle: "Four grind settings", href: "/studies/study-1", setting: "Home kitchen", outcome: "Grind first" },
    { id: 2, title: "Brewer Benchmarks", subtitle: "Time against cup quality", href: "/benchmarks", setting: "Three brewers", outcome: "Trade-off shown" }
  ]}
/>

</Section>
`;
  const indexPath = path.join(contentDir, 'index.mdx');
  if (!fs.existsSync(indexPath)) {
    fs.writeFileSync(indexPath, indexContent, 'utf-8');
  }

  // 3. content/studies/study-1.mdx
  const study1Content = `---
title: "Study 1: Grind Size and Extraction"
date: "October 2026"
abstract: |
  An illustrative comparison of four grind settings for two brewing methods.
---

<Section number="1" title="Introduction">

<Question>
Does a finer grind improve the cup for every brewing method?
</Question>

<Aside title="Key Finding">
In this made-up data, pour-over benefits from a finer grind and French press does not.
</Aside>

<Figure id="fig-study1" title="Figure 1. Preference by grind setting.">
  <DotPlot
    rows={['Coarse', 'Medium', 'Medium-fine', 'Fine']}
    x={{ min: 0, max: 1, ticks: [0, 0.25, 0.5, 0.75, 1], format: "percent" }}
    series={[
      { name: "French press", color: "--s0", values: [0.82, 0.68, 0.45, 0.22] },
      { name: "Pour-over", color: "--s1", values: [0.3, 0.55, 0.78, 0.64] }
    ]}
    legend={true}
    showDataTable={true}
  />
</Figure>

</Section>
`;
  const study1Path = path.join(studiesDir, 'study-1.mdx');
  if (!fs.existsSync(study1Path)) {
    fs.writeFileSync(study1Path, study1Content, 'utf-8');
  }

  // 4. content/benchmarks.mdx
  const benchContent = `---
title: "Brewer Benchmarks"
date: "October 2026"
abstract: |
  Time against cup quality for common home brewers, with made-up scores.
---

<Section number="1" title="Time and Quality">

<Figure id="fig-frontier" title="Figure 1. Time saved against score.">
  <XYPlot
    x={{ min: 0, max: 70, ticks: [0, 20, 40, 60], format: "percent", label: "Time saved" }}
    y={{ min: 0, max: 100, ticks: [0, 25, 50, 75, 100], format: "percent", label: "Cup score" }}
    points={[
      { x: 0, y: 92, name: "Pour-over", label: "pour-over" },
      { x: 30, y: 81, name: "French press", label: "press" },
      { x: 60, y: 66, name: "Drip machine", label: "drip" }
    ]}
    showDataTable={true}
  />
</Figure>

</Section>
`;
  const benchPath = path.join(contentDir, 'benchmarks.mdx');
  if (!fs.existsSync(benchPath)) {
    fs.writeFileSync(benchPath, benchContent, 'utf-8');
  }

  console.log(`\n🎉 Initialized new Inkblot report site in ${path.relative(process.cwd(), dir) || '.'}/`);
  console.log(`   📄 inkblot.config.ts`);
  console.log(`   📁 content/`);
  console.log(`      ├── index.mdx`);
  console.log(`      ├── benchmarks.mdx`);
  console.log(`      └── studies/study-1.mdx`);
  console.log(`\nRun:`);
  console.log(`   inkblot site dev    # Start live preview server`);
  console.log(`   inkblot site build  # Build static production site\n`);
}
