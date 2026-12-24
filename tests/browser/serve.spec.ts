import { expect, test, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeFixture } from '../serve-fixture';

let root: string;
let base: string;
let server: ChildProcess;
const errors: string[] = [];

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkblot-serve-ui-'));
  makeFixture(root);
  server = spawn('node', [path.resolve('dist/bin/inkblot.js'), 'serve', root, '--edit', '--port', '0']);
  base = await new Promise((resolve, reject) => {
    let out = '';
    server.stdout!.on('data', (data) => {
      const match = /http:\/\/localhost:\d+/.exec((out += data));
      if (match) resolve(match[0]);
    });
    server.on('exit', () => reject(new Error(out)));
  });
});
test.afterAll(() => {
  server.kill();
  fs.rmSync(root, { recursive: true, force: true });
});
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (error) => errors.push(error.message));
});
test.afterEach(() => expect(errors).toEqual([]));

const file = (name: string) => path.join(root, name);
const frame = (page: Page) => page.frameLocator('iframe.preview-frame');
const tree = (page: Page) => page.getByRole('tree');

test('tree, breadcrumbs, search and browser history', async ({ page }) => {
  await page.goto(base);
  await page.getByRole('button', { name: 'Expand reports' }).click();
  await tree(page).getByRole('link', { name: 'analysis.md' }).click();
  await expect(page).toHaveURL(`${base}/view/reports/analysis.md`);
  await expect(frame(page).getByRole('heading', { name: 'Brew analysis' })).toBeVisible();

  await page.getByRole('navigation', { name: 'breadcrumb' }).getByRole('link', { name: 'reports' }).click();
  await expect(page.locator('.directory')).toContainText('figures.mdx');
  await page.goBack();
  await expect(frame(page).getByRole('heading', { name: 'Brew analysis' })).toBeVisible();
  await page.goForward();
  await expect(page.locator('.directory')).toBeVisible();

  await page.locator('body').press('/');
  await page.getByRole('searchbox').fill('curve svg');
  await expect(page.getByRole('list', { name: 'Search results' })).toContainText('curve.svg');
  await page.getByRole('searchbox').press('Enter');
  await expect(page).toHaveURL(`${base}/view/plots/curve.svg`);
  await expect(page.locator('.media img')).toBeVisible();
});

test('plain paths work, and a missing page lists its nearest folder', async ({ page }) => {
  await page.goto(`${base}/viz/index.html`);
  await expect(page).toHaveURL(`${base}/view/viz/index.html`);
  await expect(frame(page).locator('h1')).toHaveText('Interactive chart');
  const response = await page.goto(`${base}/reports/missing/page.html`);
  expect(response!.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
  await expect(page.locator('.directory')).toContainText('figures.mdx');
  await page.locator('.directory').getByRole('link', { name: 'figures.mdx' }).click();
  await expect(page).toHaveURL(`${base}/view/reports/figures.mdx`);
});

test('deep links with unusual names', async ({ page }) => {
  await page.goto(`${base}/view/${encodeURIComponent('a folder')}/${encodeURIComponent('名前 #1?.md')}`);
  await expect(frame(page).getByRole('heading', { name: 'Unusual name' })).toBeVisible();
});

test('HTML pages run, stay sandboxed, and their links update the URL', async ({ page, context }) => {
  await page.goto(`${base}/view/viz/index.html`);
  await expect(frame(page).locator('#count')).toHaveText('3 points');
  await expect(frame(page).locator('h1')).toHaveCSS('color', 'rgb(20, 90, 160)');
  await frame(page).getByRole('button', { name: 'Add point' }).click();
  await expect(frame(page).locator('#count')).toHaveText('4 points');

  // A hostile page must not reach the explorer, its API or its tokens.
  const reach = await frame(page).locator('body').evaluate(async () => {
    const attempt = async (fn: () => unknown) => {
      try {
        await fn();
        return 'allowed';
      } catch {
        return 'blocked';
      }
    };
    return [
      await attempt(() => window.parent.document.body),
      await attempt(async () => (await fetch('/_inkblot/api/list?path=')).json()),
      await attempt(async () => (await fetch('/view/')).text()),
      await attempt(() => document.cookie),
    ];
  });
  expect(reach).toEqual(['blocked', 'blocked', 'blocked', 'blocked']);
  errors.length = 0;

  // Editing a data file the page fetched refreshes the preview.
  await page.waitForTimeout(1500);
  fs.writeFileSync(file('viz/data.json'), '{"points":[1,2,3,4,5,6,7]}');
  await expect(frame(page).locator('#count')).toHaveText('7 points', { timeout: 8000 });

  await frame(page).getByRole('link', { name: 'Back to the report' }).click();
  await expect(page).toHaveURL(`${base}/view/reports/analysis.md`);
  await page.goBack();
  await expect(page).toHaveURL(`${base}/view/viz/index.html`);
  await expect(frame(page).locator('#count')).toHaveText('7 points');

  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: 'Open file in new tab' }).click(),
  ]);
  await expect(tab.locator('#count')).toHaveText('7 points');
  expect(await tab.evaluate(() => window.origin)).toBe('null');
  await tab.close();
});

test('MDX components are interactive, and the theme follows light and dark', async ({ page }) => {
  await page.goto(`${base}/view/reports/figures.mdx`);
  await frame(page).getByRole('tab', { name: 'Details' }).click();
  await expect(frame(page).getByText('Details panel.')).toBeVisible();
  await page.getByRole('button', { name: 'Choose color mode' }).click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(frame(page).locator('html')).toHaveAttribute('data-color-mode', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-color-mode', 'dark');
  await expect(frame(page).locator('html')).toHaveAttribute('data-color-mode', 'dark');
});

test('external changes refresh documents, their images, and the tree', async ({ page }) => {
  await page.goto(`${base}/view/reports/analysis.md`);
  await expect(frame(page).getByRole('img', { name: 'Learning curve' })).toBeVisible();
  fs.appendFileSync(file('reports/analysis.md'), '\nAppended later.\n');
  await expect(frame(page).getByText('Appended later.')).toBeVisible({ timeout: 8000 });
  fs.writeFileSync(file('reports/fresh.md'), '# Fresh');
  await expect(tree(page).getByRole('link', { name: 'fresh.md' })).toBeVisible({ timeout: 8000 });
  fs.rmSync(file('reports/fresh.md'));
  await expect(tree(page).getByRole('link', { name: 'fresh.md' })).toHaveCount(0, { timeout: 8000 });

  await page.goto(`${base}/view/later.md`);
  await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
  fs.writeFileSync(file('later.md'), '# Created later');
  await expect(frame(page).getByRole('heading', { name: 'Created later' })).toBeVisible({ timeout: 8000 });
});

test('Markdown editor: live preview, save, and conflicts', async ({ page }) => {
  fs.writeFileSync(file('draft.md'), '# Draft\n');
  await page.goto(`${base}/view/draft.md`);
  await page.getByRole('button', { name: 'Edit' }).click();
  const editor = page.getByRole('textbox', { name: 'Source editor' });
  await editor.fill('# Draft\n\nTyped, with $x^2$.\n');
  await expect(frame(page).getByText('Typed, with')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Unsaved changes');
  expect(fs.readFileSync(file('draft.md'), 'utf8')).toBe('# Draft\n');
  await editor.press('ControlOrMeta+s');
  await expect(page.getByRole('status')).toHaveText('Saved');
  expect(fs.readFileSync(file('draft.md'), 'utf8')).toBe('# Draft\n\nTyped, with $x^2$.\n');

  await editor.fill('# Mine\n');
  fs.writeFileSync(file('draft.md'), '# Theirs\n');
  await expect(page.getByRole('alert')).toContainText('changed on disk', { timeout: 8000 });
  await page.getByRole('button', { name: 'Discard mine and reload' }).click();
  await expect(editor).toHaveValue('# Theirs\n');
});

test('source editor keeps CRLF line endings', async ({ page }) => {
  fs.writeFileSync(file('win.py'), 'a = 1\r\nb = 2\r\n');
  await page.goto(`${base}/view/win.py?edit=1`);
  const editor = page.getByRole('textbox', { name: 'Source editor' });
  await expect(editor).toHaveValue('a = 1\nb = 2\n');
  await editor.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(e.value.length, e.value.length));
  await editor.focus();
  await editor.pressSequentially('c = 3');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved');
  expect(fs.readFileSync(file('win.py'), 'utf8')).toBe('a = 1\r\nb = 2\r\nc = 3');
});

test('CSV sorting, source toggle, PDF and narrow screens', async ({ page }) => {
  await page.goto(`${base}/view/results.csv`);
  const first = page.locator('.data-table tbody tr').first();
  await expect(first).toContainText('best, so far');
  await page.getByRole('button', { name: 'run' }).click();
  await expect(first).toContainText('said "ok"');
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(page.locator('.source-code')).toContainText('run,score,note');
  await expect(page).toHaveURL(`${base}/view/results.csv?source=1`);

  await page.goto(`${base}/view/paper.pdf`);
  await expect(page.locator('iframe[title="paper.pdf"]')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto(`${base}/view/reports/analysis.md`);
  await expect(page.locator('.sidebar')).toBeHidden();
  await page.getByRole('button', { name: 'Toggle file tree' }).click();
  await expect(page.locator('.sidebar')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
