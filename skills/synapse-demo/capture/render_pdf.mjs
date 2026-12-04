// Render an HTML stage document to PDF next to it (e.g. a methods doc to upload on camera).
// Usage: npm run pdf -- episodes/<episode>/stage/<doc>.html
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const src = path.resolve(process.argv[2] ?? '');
if (!src.endsWith('.html')) {
  console.error('Usage: npm run pdf -- <path/to/doc.html>');
  process.exit(2);
}
const out = src.replace(/\.html$/, '.pdf');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(src).href);
await page.pdf({ path: out, format: 'Letter', printBackground: true, preferCSSPageSize: true });
await browser.close();
console.log(`Wrote ${out}`);
