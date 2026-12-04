// One-time (or when the session expires) interactive login.
// Opens a headed Chromium with a persistent profile in .auth/profile; log in to Synapse,
// then close the window. Capture runs reuse the same profile, so they start logged in.
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const profileDir = path.join(root, '.auth', 'profile');
const startUrl = process.env.SYNAPSE_URL ?? 'https://www.synapse.org/LoginPlace:0';

const context = await chromium.launchPersistentContext(profileDir, {
  headless: false,
  viewport: null, // use the real window size while logging in
  args: ['--window-size=1400,1000'],
});
const page = context.pages()[0] ?? (await context.newPage());
await page.goto(startUrl);
console.log(`Log in to Synapse in the opened window, then close it.\nProfile: ${profileDir}`);

await new Promise(resolve => context.on('close', resolve));
console.log('Browser closed; session saved to profile.');
