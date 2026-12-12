// Verify the saved profile is logged in: load a Synapse page headlessly and screenshot it.
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = process.argv[2] ?? 'https://www.synapse.org/';
const ctx = await chromium.launchPersistentContext(path.join(root, '.auth', 'profile'), {
  headless: true, viewport: { width: 1920, height: 1080 },
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
await page.waitForTimeout(3000);
const loginVisible = await page.getByRole('link', { name: /log ?in/i }).first().isVisible().catch(() => false);
const shot = path.join(root, 'out', 'session_check.png');
await page.screenshot({ path: shot });
console.log(JSON.stringify({ url: page.url(), loggedIn: !loginVisible, screenshot: shot }));
await ctx.close();
