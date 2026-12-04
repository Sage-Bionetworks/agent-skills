// Shared capture harness for Synapse demo episodes.
//
// An episode's flow.mjs receives a harness `h` and drives the browser with it:
//   h.ctx, h.page         Playwright persistent context + first page (already recording)
//   h.board, h.stage      the episode's storyboard.json and stage settings: stage/stage.json,
//                         overlaid by stage/stage.local.json (gitignored), plus `current` =
//                         .stage/current_task.json written by the episode's reset (or null)
//   h.episodeDir          absolute path of the episode folder
//   h.trackPage(p, name)  register a page (each page = its own video, e.g. a new tab)
//   h.mark(p, id, extra)  record that storyboard step `id` starts now on page p
//   h.endMark(p, id)      record when the latest `id` step ended (optional)
//   h.shot(p, name, loc)  save a full-res still + the locator's bounding box (for zooms)
//   h.glideClick(p, loc)  move the visible cursor to loc, pause, click
//   h.hold(p, ms)         wait (readability pauses on camera)
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// Headless video has no mouse pointer; draw one that follows Playwright's mouse, with a click ripple.
export const cursorScript = () => {
  const install = () => {
    if (document.getElementById('__demo_cursor')) return;
    const c = document.createElement('div');
    c.id = '__demo_cursor';
    c.innerHTML = `<svg width="28" height="28" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.5-3.5 7z"
      fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 2147483647,
      pointerEvents: 'none', transform: 'translate(-200px,-200px)' });
    document.documentElement.appendChild(c);
    const ring = document.createElement('div');
    Object.assign(ring.style, { position: 'fixed', width: '36px', height: '36px', marginLeft: '-18px',
      marginTop: '-18px', borderRadius: '50%', border: '3px solid #2f7cf6', zIndex: 2147483646,
      pointerEvents: 'none', opacity: '0', left: '0', top: '0' });
    document.documentElement.appendChild(ring);
    window.addEventListener('mousemove', e => {
      c.style.transform = `translate(${e.clientX - 4}px, ${e.clientY - 2}px)`;
    }, true);
    window.addEventListener('mousedown', e => {
      ring.style.left = `${e.clientX}px`; ring.style.top = `${e.clientY}px`;
      ring.animate([{ opacity: 0.9, transform: 'scale(0.4)' }, { opacity: 0, transform: 'scale(1.6)' }],
        { duration: 450, easing: 'ease-out' });
    }, true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
};

// Launch the saved login profile. Only one process can hold a profile at a time:
// close any login/codegen window first.
export function launchProfile(profileDir, options = {}) {
  if (!fs.existsSync(profileDir)) throw new Error(`No login profile at ${profileDir}: run \`npm run login\`.`);
  return chromium.launchPersistentContext(profileDir, options);
}

// Standard Synapse preflight (not recorded): standard UI, no cookie banner, logged in.
export async function synapsePreflight(profileDir, url, extraCheck) {
  const ctx = await launchProfile(profileDir, { headless: true });
  try {
    // Experimental features change the UI; drop them so the video shows what users see.
    await ctx.clearCookies({ name: 'SynapseTestWebsite' });
    await ctx.clearCookies({ name: 'SynapseExperimentalFeatures' });
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    // Synapse pages never reach 'networkidle' (polling); wait for 'load' + specific elements instead.
    await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForTimeout(3000);
    // Choose once so the consent banner never appears on camera.
    await page.getByRole('button', { name: /disable all/i }).click({ timeout: 4000 }).catch(() => {});
    const loginLink = await page.getByRole('link', { name: /log ?in/i }).first().isVisible().catch(() => false);
    if (loginLink) throw new Error('Not logged in: run `npm run login`.');
    if (extraCheck) await extraCheck(page);
  } finally {
    await ctx.close();
  }
}

const readJson = f => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);

// Stage settings: tracked defaults, then local overrides (point an episode at your own sandbox
// without editing tracked files), plus what the last reset created.
export function loadStage(root, episodeDir) {
  return {
    ...readJson(path.join(episodeDir, 'stage', 'stage.json')),
    ...readJson(path.join(episodeDir, 'stage', 'stage.local.json')),
    current: readJson(path.join(root, '.stage', 'current_task.json')),
  };
}

export async function runTake({ root, episode, flow, preflight }) {
  const episodeDir = path.join(root, 'episodes', episode);
  const board = JSON.parse(fs.readFileSync(path.join(episodeDir, 'storyboard.json'), 'utf8'));
  const stage = loadStage(root, episodeDir);
  const profileDir = path.join(root, '.auth', 'profile');
  const size = { width: board.width, height: board.height };
  const takeDir = path.join(root, 'out', 'takes', episode, new Date().toISOString().replace(/[:.]/g, '-'));
  fs.mkdirSync(path.join(takeDir, 'shots'), { recursive: true });
  console.log(`Take: ${takeDir}`);

  if (preflight) await preflight({ profileDir, board, stage, episodeDir });

  const timeline = { episode, take: path.basename(takeDir), pages: {}, steps: [], shots: {} };
  const pageInfo = new Map(); // page -> { name, t0 }
  const ctx = await launchProfile(profileDir, {
    headless: !process.env.HEADED,
    viewport: size,
    deviceScaleFactor: 1,
    recordVideo: { dir: takeDir, size },
  });
  await ctx.addInitScript(cursorScript);

  const h = {
    ctx, board, stage, episodeDir,
    page: ctx.pages()[0] ?? (await ctx.newPage()),
    // Video for a page starts when the page is created, so timestamps are relative to that.
    trackPage(p, name) {
      pageInfo.set(p, { name, t0: Date.now() });
      timeline.pages[name] = { video: null };
    },
    mark(p, id, extra = {}) {
      const { name, t0 } = pageInfo.get(p);
      const step = { id, page: name, t: Date.now() - t0, ...extra };
      timeline.steps.push(step);
      console.log(`  [${name} +${(step.t / 1000).toFixed(1)}s] ${id}`);
    },
    endMark(p, id) {
      const step = [...timeline.steps].reverse().find(s => s.id === id);
      if (step) step.end = Date.now() - pageInfo.get(p).t0;
    },
    async shot(p, name, locator) {
      const file = path.join(takeDir, 'shots', `${name}.png`);
      await p.screenshot({ path: file });
      // Short timeout: boundingBox() otherwise waits 30 s for a locator that doesn't match.
      const box = locator ? await locator.boundingBox({ timeout: 2000 }).catch(() => null) : null;
      timeline.shots[name] = { file: path.relative(takeDir, file), box };
    },
    async glideClick(p, locator, { pause = 300 } = {}) {
      await locator.waitFor({ state: 'visible', timeout: 60_000 });
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 28 });
      await p.waitForTimeout(pause);
      await locator.click();
    },
    hold: (p, ms) => p.waitForTimeout(ms),
  };
  h.trackPage(h.page, 'main');

  let ok = false;
  try {
    await flow(h);
    ok = true;
  } finally {
    const pages = [...pageInfo.entries()];
    // Resolve video paths BEFORE closing: video.saveAs() fails once a persistent context
    // (and with it the browser) is closed, but the local files are finalized by close().
    const videos = await Promise.all(pages.map(async ([p, { name }]) => [name, await p.video()?.path()]));
    await ctx.close(); // finalizes videos
    for (const [name, src] of videos) {
      if (!src || !fs.existsSync(src)) continue;
      const dest = path.join(takeDir, `${name}.webm`);
      fs.renameSync(src, dest);
      timeline.pages[name].video = path.basename(dest);
    }
    timeline.complete = ok;
    fs.copyFileSync(path.join(episodeDir, 'storyboard.json'), path.join(takeDir, 'storyboard.json'));
    fs.writeFileSync(path.join(takeDir, 'timeline.json'), JSON.stringify(timeline, null, 2));
    console.log(`${ok ? 'Complete' : 'INCOMPLETE'} take: ${takeDir}`);
  }
}
