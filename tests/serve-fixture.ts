/** A directory with mixed file types and nested folders. */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    let crc = ~0;
    for (const byte of body) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(~crc >>> 0, body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      rows.set([(x * 255) / width, (y * 255) / height, 160], y * (width * 3 + 1) + 1 + x * 3);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function pdf(text: string): string {
  const stream = `BT /F1 24 Tf 40 150 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  return `${out}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

export function makeFixture(root: string): void {
  const write = (name: string, content: string | Buffer) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), content);
  };
  write(
    'reports/analysis.md',
    `---
title: "Brew analysis"
date: 2026-03-04
---

## Summary

Error grows as $\\epsilon_t \\le L^t \\epsilon_0$ for brew {t} <10 minutes.

$$\\mathcal{L} = \\frac{1}{N}\\sum_i \\lVert y_i - \\hat y_i \\rVert^2$$

| Model | Score |
| --- | ---: |
| Baseline | 0.71 |
| Dialled in | 0.84 |

\`\`\`python
def brew(model, state, steps):
    for _ in range(steps):
        state = model(state)
    return state
\`\`\`

![Learning curve](../plots/curve.png)

[Figures](figures.mdx) · [Interactive chart](../viz/index.html) · [Results](../results.csv)

<details onclick="alert(1)"><summary>Raw HTML details</summary>Seed 7.</details>
`,
  );
  write(
    'reports/figures.mdx',
    `---
title: "Figures"
---

<Section number="1" title="Grind" id="grind">

<Question>Does a finer grind help?</Question>

<Aside title="Setup">Three cups per setting.</Aside>

<DotPlot
  rows={['Coarse', 'Fine']}
  x={{ min: 0, max: 1, ticks: [0, 0.5, 1], format: "percent" }}
  series={[{ name: "Fine grind", color: "--s1", values: [{ v: 0.4, lo: 0.3, hi: 0.5 }, { v: 0.7, lo: 0.6, hi: 0.8 }] }]}
  showDataTable={true}
/>

<Tabs>
  <Tab label="Overview">Overview panel.</Tab>
  <Tab label="Details">Details panel.</Tab>
</Tabs>

<Equation math="E = mc^2" />

</Section>
`,
  );
  write(
    'viz/index.html',
    `<!doctype html>
<html><head><title>Chart</title><link rel="stylesheet" href="style.css"></head>
<body><h1>Interactive chart</h1><button id="add">Add point</button><output id="count">loading</output>
<p><a href="../reports/analysis.md">Back to the report</a></p>
<script type="module" src="app.js"></script></body></html>
`,
  );
  write('viz/style.css', 'body { font-family: system-ui; margin: 24px } h1 { color: rgb(20, 90, 160) }\n');
  write(
    'viz/app.js',
    `const data = await (await fetch('data.json')).json();
localStorage.setItem('seen', '1');
let count = data.points.length;
const out = document.getElementById('count');
const show = () => (out.textContent = count + ' points');
document.getElementById('add').onclick = () => { count++; show(); };
show();
`,
  );
  write('viz/data.json', '{"points":[1,2,3]}\n');
  write('plots/curve.png', png(360, 220));
  write(
    'plots/curve.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="#fff"/><path d="M10 90 C60 20 120 30 190 10" fill="none" stroke="#2563eb" stroke-width="3"/></svg>\n',
  );
  write('paper.pdf', pdf('Inkblot preview PDF'));
  write('results.csv', 'run,score,note\n10,0.91,"best, so far"\n2,0.84,"said ""ok"""\n');
  write('metrics.json', '{"loss":0.12,"steps":[1,2,3],"config":{"lr":0.001}}\n');
  write('train.py', 'def main():\n    print("training")\n');
  write('model.ckpt', Buffer.from([0, 1, 2, 3, 0, 255]));
  write('node_modules/pkg/buried.js', 'export {};\n');
  write('a folder/名前 #1?.md', '# Unusual name\n');
}
